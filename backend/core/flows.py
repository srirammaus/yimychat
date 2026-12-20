"""Tenant-scoped automation drafts and immutable publication snapshots."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from providers.registry import capabilities
from .channel_access import require_channel
from .access import current_user
from .db import tenant_session
from .models import connections, flows, flow_versions


class Graph(BaseModel):
    nodes: list[dict] = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def structure(self):
        ids = set()
        for node in self.nodes:
            key = node.get("id")
            if not isinstance(key, str) or not key or key in ids:
                raise ValueError("Each step needs a unique ID")
            ids.add(key)
            if node.get("type") not in ("trigger", "message", "choices", "ask", "condition", "delay", "end"):
                raise ValueError("Unsupported step")
            if not isinstance(node.get("config"), dict) or not isinstance(node.get("branches"), list):
                raise ValueError("Invalid step configuration")
            for field in ("options", "blocks"):
                values = node["config"].get(field, [])
                if not isinstance(values, list) or not all(isinstance(item, dict) for item in values):
                    raise ValueError("Invalid content")
            if not all(isinstance(branch, dict) for branch in node["branches"]):
                raise ValueError("Invalid branches")
        return self


class NewFlow(Graph):
    name: str = Field(min_length=1, max_length=120, pattern=r"\S")
    connection_id: UUID


class Revision(BaseModel):
    revision: int = Field(ge=0)


class Draft(Graph, Revision):
    pass


def validate_publish(nodes, channel):
    caps = capabilities(channel)
    if not caps["connected"]:
        raise HTTPException(409, "Connect the selected channel before publishing.")
    allowed = caps["steps"]
    if any(n["type"] != "trigger" and n["type"] not in allowed for n in nodes):
        raise HTTPException(422, "A step is unavailable on this connection.")

    triggers = [n for n in nodes if n["type"] == "trigger"]
    if len(triggers) != 1 or triggers[0]["config"].get("connectionId") != str(channel.id):
        raise HTTPException(422, "Use one trigger bound to the selected connection.")
    by_id = {node["id"]: node for node in nodes}
    pending = [triggers[0]["id"]]
    visited = set()
    while pending:
        key = pending.pop()
        if key in visited:
            continue
        if not isinstance(key, str) or key not in by_id:
            raise HTTPException(422, "Repair a missing branch destination.")
        visited.add(key)
        node = by_id[key]
        config = node["config"]
        kind = node["type"]
        if kind == "trigger":
            if config.get("aiIntent") or not config.get("enabled", True):
                raise HTTPException(422, "Enable the keyword trigger and disable AI intent.")
            if not config.get("defaultReply") and not any(str(k).strip() for k in config.get("keywords", [])):
                raise HTTPException(422, "Add a keyword or enable the default reply.")
        if kind in ("ask", "choices"):
            if not config.get("saveTo") or not 1 <= config.get("timeoutMinutes", 30) <= 525600:
                raise HTTPException(422, "Set a reply variable and a positive timeout.")
            validation = config.get("validation", {})
            if validation.get("rule") == "pattern" or config.get("answerType") == "choice":
                raise HTTPException(422, "Use a supported validation rule or a choices step.")
            if validation.get("rule", "none") != "none" and not str(validation.get("value", "")).isdigit():
                raise HTTPException(422, "Provide a numeric validation limit.")
        if kind == "delay" and (config.get("unit") not in ("minutes", "hours", "days")
                                or not 1 <= config.get("amount", 0) <= 525600):
            raise HTTPException(422, "Set a positive delay in minutes, hours or days.")
        if kind == "message":
            blocks = config.get("blocks", [])
            if not blocks or any(b.get("kind") != "text" or not str(b.get("text") or "").strip()
                                 for b in blocks) or caps["content"].get("text") != "native":
                raise HTTPException(422, "Enter a supported text message.")
        options = config.get("options", [])
        if kind in ("choices", "ask") and not str(config.get("question") or "").strip():
            raise HTTPException(422, "Enter a question.")
        if kind == "choices":
            if caps.get("choices") != "fallback" or not config.get("numberedFallback"):
                raise HTTPException(422, "Enable numbered replies for this connection.")
            if not options or any(not o.get("label") or not o.get("id") or not o.get("to") for o in options):
                raise HTTPException(422, "Label and connect every choice.")
        for edge in node["branches"] + options:
            if edge.get("to"):
                if not isinstance(edge["to"], str):
                    raise HTTPException(422, "Invalid destination.")
                pending.append(edge["to"])
    if len(visited) < 2 or len(visited) != len(nodes):
        raise HTTPException(422, "Connect all steps to the trigger before publishing.")


def routes(require_app):
    router = APIRouter(prefix="/apps/{app_id}/flows")

    @router.post("")
    def create(app_id: UUID, data: NewFlow, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            channel = conn.execute(select(connections).where(connections.c.id == data.connection_id,
                    connections.c.application_id == app_id)).first()
            if not channel or not capabilities(channel)["steps"]:
                raise HTTPException(404, "Connection unavailable")
            require_channel(conn, tenant, f"{channel.channel}.{channel.provider}")
            return conn.execute(flows.insert().values(workspace_id=tenant, application_id=app_id,
                name=data.name.strip(), connection_id=data.connection_id, draft_graph={"nodes": data.nodes})
                .returning(flows)).mappings().one()

    def locked(conn, app_id, fid, revision):
        flow = conn.execute(select(flows).where(flows.c.application_id == app_id,
            flows.c.id == fid).with_for_update()).first()
        if not flow:
            raise HTTPException(404, "Flow unavailable")
        if flow.draft_revision != revision:
            raise HTTPException(409, "Another editor changed this flow. Reload before editing.")
        return flow

    @router.put("/{fid}/draft")
    def save(app_id: UUID, fid: UUID, data: Draft, tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            locked(conn, app_id, fid, data.revision)
            return conn.execute(flows.update().where(flows.c.id == fid).values(
                draft_graph={"nodes":data.nodes}, draft_revision=data.revision + 1)
                .returning(flows)).mappings().one()

    @router.post("/{fid}/publish")
    def publish(app_id: UUID, fid: UUID, data: Revision, tenant=Depends(require_app), user=Depends(current_user)):
        with tenant_session(tenant) as conn:
            flow = locked(conn, app_id, fid, data.revision)
            channel = conn.execute(select(connections).where(connections.c.id == flow.connection_id,
                connections.c.application_id == app_id)).one()
            require_channel(conn, tenant, f"{channel.channel}.{channel.provider}")
            validate_publish(flow.draft_graph["nodes"], channel)
            latest = conn.execute(select(flow_versions).where(flow_versions.c.flow_id == fid)
                .order_by(flow_versions.c.version_no.desc()).limit(1)).first()
            snapshot = dict(capabilities(channel), provider=channel.provider, channel=channel.channel)
            if (latest and latest.graph == flow.draft_graph and latest.connection_id == channel.id
                    and latest.capability_snapshot == snapshot):
                return {"version_id": latest.id, "version": latest.version_no}
            number = latest.version_no + 1 if latest else 1
            vid = conn.scalar(flow_versions.insert().values(workspace_id=tenant, application_id=app_id,
                flow_id=fid, version_no=number, graph=flow.draft_graph, connection_id=channel.id,
                capability_snapshot=snapshot, published_by=user["id"]).returning(flow_versions.c.id))
            conn.execute(flows.update().where(flows.c.id == fid).values(published_version_id=vid))
            return {"version_id": vid, "version": number}

    return router




