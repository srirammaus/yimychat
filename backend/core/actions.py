"""Per-application action catalogue. Only operators can register real destinations."""
import json
import os
import re
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert

from .db import tenant_session
from .models import business_actions as actions, action_calls, flows, flow_versions, runs

FIXTURES = {
    "coverage": ("Check coverage", ["city"], {"available": "boolean"}),
    "slots": ("Find pickup slots", ["city"], {"first": "string"}),
    "booking": ("Create sample pickup", ["slot"], {"reference": "string"}),
    "dispatch": ("Notify sample driver", ["reference"], {"accepted": "boolean"}),
    "crm": ("Update sample CRM", ["reference"], {"accepted": "boolean"}),
}


def enabled():
    return os.getenv("YIMY_ACTIONS", "1") == "1"


def registry(app_id, db=None):
    entries = {}
    for key, (name, inputs, outputs) in FIXTURES.items():
        entries["demo_" + key] = dict(name="Demo - " + name, ref="fixture:" + key,
            inputs=inputs, outputs=outputs, readOnly=key in ("coverage", "slots"), idempotent=True)
    for key, spec in json.loads(os.getenv("YIMY_ACTION_REGISTRY", "{}")).get(str(app_id), {}).items():
        target = urlsplit(spec["url"])
        if (key.startswith("demo_") or not re.fullmatch(r"[a-z][a-z0-9_]{0,49}", key)
                or target.scheme != "https" or not target.hostname or target.username or target.password
                or target.query or target.fragment or not re.fullmatch(r"YIMY_TOKEN_[A-Z0-9_]+", spec["tokenEnv"])
                or not isinstance(spec["readOnly"], bool) or not isinstance(spec["idempotent"], bool)
                or not isinstance(spec["inputs"], list) or not isinstance(spec["outputs"], dict)
                or any(not re.fullmatch(r"[a-zA-Z_]\w*", k) for k in [*spec["inputs"], *spec["outputs"]])
                or not set(spec["outputs"].values()) <= {"string", "number", "boolean"}):
            raise ValueError("Invalid operator action definition")
        entries[key] = dict(name=spec["name"], ref=spec["url"], tokenEnv=spec["tokenEnv"],
            inputs=spec["inputs"], outputs=spec["outputs"], readOnly=spec["readOnly"], idempotent=spec["idempotent"])
    if db is not None:
        for row in db.execute(text("""SELECT id,action_key,spec FROM business_action_registry
                WHERE application_id=:app AND enabled"""),dict(app=app_id)):
            # Conflicting names must never silently change a published destination.
            if row.action_key in entries:
                del entries[row.action_key]
                continue
            entries[row.action_key] = dict(row.spec, registryId=str(row.id))
    return entries


def catalog(db, app_id):
    try:
        approved = registry(app_id, db)
    except (ValueError, KeyError, TypeError, AttributeError):
        # Invalid operator configuration must not disable the rest of the workspace.
        return {}
    result = {}
    for row in db.execute(select(actions).where(actions.c.application_id == app_id, actions.c.enabled)):
        spec = approved.get(row.action_key)
        if spec and row.endpoint_ref == spec["ref"] and row.credential_ref == spec.get("tokenEnv", spec.get("registryId")) and (
                not spec.get("tokenEnv") or os.getenv(spec["tokenEnv"])):
            result[row.action_key] = dict(spec, id=str(row.id), key=row.action_key)
    return result


def public(db, app_id):
    if not enabled():
        return []
    return [dict(key=a["key"], name=a["name"], inputs=a["inputs"], outputs=a["outputs"],
                 readOnly=a["readOnly"], idempotent=a["idempotent"], status="configured",
                 fixture=a["ref"].startswith("fixture:")) for a in catalog(db, app_id).values()]


def install(db, tenant, app_id, fixtures):
    try:
        entries = registry(app_id, db)
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(422, "Check the server action registry configuration.") from None
    for key, spec in entries.items():
        if spec["ref"].startswith("fixture:") != fixtures:
            continue
        db.execute(insert(actions).values(workspace_id=tenant, application_id=app_id, action_key=key,
            endpoint_ref=spec["ref"], method="GET" if spec["readOnly"] else "POST",
            credential_ref=spec.get("tokenEnv", spec.get("registryId")), input_map=spec["inputs"], output_map=spec["outputs"],
            supports_idempotency=spec["idempotent"]).on_conflict_do_update(
                index_elements=[actions.c.application_id, actions.c.action_key],
                set_={"enabled": True}, where=actions.c.enabled.is_(False)))


def lock_catalog(db, app_id):
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:scope))"), {"scope": "actions:"+str(app_id)})


def disable_unused(db, app_id, demo, key):
    target = actions.c.endpoint_ref.startswith("fixture:")
    where = (actions.c.application_id == app_id, actions.c.enabled,
             target if demo else (~target & (actions.c.action_key == key)))
    rows = db.execute(select(actions.c.id, actions.c.action_key).where(*where)).all()
    if not rows:
        raise HTTPException(404, "No matching enabled actions. Refresh this page.")
    keys = {row.action_key for row in rows}

    def uses(graph):
        return any(n.get("type") in ("action", "background") and n["config"].get("actionKey") in keys
                   for n in graph.get("nodes", []))

    definitions = select(flows.c.name, flows.c.draft_graph, flow_versions.c.graph).outerjoin(
        flow_versions, flow_versions.c.id == flows.c.published_version_id).where(flows.c.application_id == app_id)
    for name, draft, published in db.execute(definitions):
        if uses(draft) or (published and uses(published)):
            raise HTTPException(409, f'An action is used by "{name}". Remove it from the draft and any published version first.')
    active = select(flow_versions.c.graph).join(runs, runs.c.flow_version_id == flow_versions.c.id).where(
        runs.c.application_id == app_id, runs.c.ended_at.is_(None)).distinct()
    pending = select(action_calls.c.id).where(action_calls.c.application_id == app_id,
        action_calls.c.action_id.in_([r.id for r in rows]), action_calls.c.finished_at.is_(None)).limit(1)
    if any(uses(graph) for graph in db.scalars(active)) or db.scalar(pending):
        raise HTTPException(409, "An active conversation or pending request still uses this action. Try again when it finishes.")
    db.execute(actions.update().where(*where).values(enabled=False))


def routes(require_app):
    router = APIRouter(prefix="/apps/{app_id}/actions")

    @router.get("")
    def list_actions(app_id: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as db:
            return public(db, app_id)

    @router.post("/enable/{kind}")
    def enable(app_id: UUID, kind: str, tenant=Depends(require_app)):
        if not enabled() or kind not in ("fixtures", "registered"):
            raise HTTPException(403, "Action setup unavailable")
        with tenant_session(tenant) as db:
            lock_catalog(db, app_id)
            install(db, tenant, app_id, kind == "fixtures")
            return public(db, app_id)

    @router.post("/disable/{kind}")
    def disable(app_id: UUID, kind: str, key: str | None = None, tenant=Depends(require_app)):
        if kind not in ("fixtures", "registered") or (kind == "registered" and not key):
            raise HTTPException(422, "Choose demo actions or one registered action.")
        with tenant_session(tenant) as db:
            lock_catalog(db, app_id)
            disable_unused(db, app_id, kind == "fixtures", key)
            return public(db, app_id)

    return router

