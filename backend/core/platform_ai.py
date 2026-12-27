"""Superadmin control plane. Never expose provider credentials or raw responses."""
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import text

from ai.intent import classify
from ai.registry import PRESETS, fingerprint, ready, endpoint, vault
from .db import engine
from .models import platform_audit
from .platform_admin import kt

class SafeRoute(APIRoute):
    validation_message = "Check the AI configuration fields."

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request):
            try:
                return await handler(request)
            except RequestValidationError:
                # Standard validation errors can echo the original request body.
                raise HTTPException(422, self.validation_message) from None

        return handle


router = APIRouter(prefix="/platform/ai", route_class=SafeRoute)
SAMPLES = [
    dict(name="Pickup", description="Arrange collection of laundry", examples=["Collect my clothes"]),
    dict(name="Pricing", description="Ask for service rates", examples=["How much does it cost?"]),
    dict(name="Tracking", description="Check an existing order", examples=["Where is my order?"]),
]


class Config(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    alias: str = Field(pattern="^[A-Z][A-Z0-9_]{0,49}$")
    provider: Literal["nvidia","openai","compatible"]
    model: str = Field(pattern="^[A-Za-z0-9_.:/-]{1,150}$")
    credential: str | None = Field(default=None, pattern="^[A-Z][A-Z0-9_]{1,79}$")
    api_key: SecretStr | None = None
    base_url: str | None = Field(default=None, max_length=300)
    timeout_seconds: int = Field(default=10, ge=2, le=30)
    revision: int = Field(default=0, ge=0)


class Switch(BaseModel):
    version_id: UUID | None
    revision: int


class Approval(BaseModel):
    provider: str = Field(max_length=300)
    enabled: bool
    daily_limit: int = Field(ge=1, le=100000)
    revision: int = 0


class Sample(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    connection_id: UUID | None = None


def audit(db, actor, operation, resource=None, tenant=None):
    db.execute(platform_audit.insert().values(actor_user_id=actor, resource_type="ai",
        resource_id=resource, target_tenant_id=tenant, operation=operation, outcome="success"))


def version(db, vid):
    row = db.execute(text("SELECT * FROM ai_versions WHERE id=:id"),dict(id=vid)).mappings().first()
    if not row:
        raise HTTPException(404, "Unknown AI connection version.")
    return row


def available(db):
    return bool(db.scalar(text("SELECT 1 FROM ai_intent_access")))


@router.get("")
def overview(actor=Depends(kt)):
    with engine.connect() as db:
        versions = []
        for row in db.execute(text("""SELECT c.alias,v.* FROM ai_versions v JOIN ai_connections c
                ON v.connection_id=c.id ORDER BY c.created_at,v.revision DESC""")).mappings():
            safe = {k:row[k] for k in ("id","connection_id","alias","revision","model","provider",
                    "base_url","approval_scope","credential","timeout_seconds","tested_at","test_status")}
            safe["stored_key"] = bool(row["encrypted_key"])
            versions.append(dict(safe, has_key=bool(fingerprint(row)), ready=ready(row)))
        def rows(query):
            return db.execute(text(query)).mappings().all()
        return dict(encryption_ready=vault() is not None, presets=PRESETS, versions=versions, binding=rows("SELECT * FROM ai_bindings WHERE feature='intent'")[0],
            workspaces=rows("""SELECT w.id,w.name,count(d.message_id) AS used,coalesce(sum(d.tokens),0) AS tokens
                FROM workspaces w LEFT JOIN ai_decisions d ON d.workspace_id=w.id AND
                d.created_at >= date_trunc('day',now(),'UTC') WHERE w.status='active' GROUP BY w.id ORDER BY w.name"""),
            approvals=rows("SELECT * FROM ai_approvals"),
            channels=rows("""SELECT c.id,c.workspace_id,c.channel,c.provider,a.name FROM connections c
                JOIN applications a ON c.application_id=a.id WHERE c.status <> 'ARCHIVED'"""),
            history=rows("""SELECT occurred_at,operation,resource_id,target_tenant_id,actor_user_id
                FROM platform_audit WHERE resource_type='ai' ORDER BY occurred_at DESC LIMIT 25"""),
            worker=bool(db.scalar(text("SELECT 1 FROM worker_health WHERE id=4 AND last_seen>now()-interval '90 seconds'"))))


@router.post("/connections")
def save(data: Config, actor=Depends(kt)):
    try:
        url = endpoint(data.provider, data.base_url)
    except ValueError:
        raise HTTPException(422, "Use the preset URL or choose Custom with a public HTTPS base URL.") from None
    key = data.api_key.get_secret_value().strip() if data.api_key else ""
    credential = data.credential
    prefix = PRESETS[data.provider]["credential"]
    if credential and (key or not prefix or not (credential == prefix or credential.startswith(prefix+"_"))):
        raise HTTPException(422, "Invalid credential source.")
    encrypted = None
    if key:
        if len(key)>4096 or not key.isascii() or not all(33 <= ord(c) <= 126 for c in key):
            raise HTTPException(422, "Enter a valid API key without spaces.")
        box = vault()
        if not box:
            raise HTTPException(503, "Configure the master encryption key on the server.")
        encrypted = box.encrypt(key.encode()).decode()
    with engine.begin() as db:
        db.execute(text("INSERT INTO ai_connections(alias) VALUES(:a) ON CONFLICT DO NOTHING"),dict(a=data.alias))
        cid = db.scalar(text("SELECT id FROM ai_connections WHERE alias=:a FOR UPDATE"),dict(a=data.alias))
        current = db.scalar(text("SELECT coalesce(max(revision),0) FROM ai_versions WHERE connection_id=:c"),dict(c=cid))
        if data.revision != current:
            raise HTTPException(409, "Alias exists or revision changed. Refresh and edit the latest version.")
        if not encrypted and not credential:
            prior = db.execute(text("""SELECT provider,base_url,credential,encrypted_key FROM ai_versions
                WHERE connection_id=:cid AND revision=:r"""),dict(cid=cid,r=current)).first()
            if not prior or prior.provider!=data.provider or prior.base_url!=url:
                raise HTTPException(422, "Enter a new API key for this destination.")
            encrypted, credential = prior.encrypted_key, prior.credential
        vid = db.scalar(text("""INSERT INTO ai_versions(connection_id,revision,provider,model,credential,
            timeout_seconds,base_url,encrypted_key)
            VALUES(:cid,:revision+1,:provider,:model,:credential,:timeout_seconds,:url,:encrypted) RETURNING id"""),
            dict(cid=cid, revision=current, provider=data.provider, model=data.model, credential=credential,
                 timeout_seconds=data.timeout_seconds, url=url, encrypted=encrypted))
        audit(db,actor,f"Saved {data.alias} v{current+1}",vid)
        return {"id":vid}


@router.post("/versions/{vid}/test")
def test_connection(vid: UUID, actor=Depends(kt)):
    with engine.connect() as db:
        spec = version(db,vid)
    result = classify(spec,"Can you collect my laundry tomorrow?",SAMPLES)
    status = "passed" if result["selected"] == "C1" else (
        "unexpected_intent" if result["status"] in ("matched","no_match") else result["status"])
    with engine.begin() as db:
        db.execute(text("""UPDATE ai_versions SET tested_at=now(),test_status=:s,fingerprint=:f
            WHERE id=:v"""),dict(s=status,f=fingerprint(spec) if status=="passed" else None,v=vid))
        audit(db,actor,"Connection test / "+status,vid)
    return dict(status=status,elapsed_ms=result["elapsed_ms"])


@router.post("/binding")
def switch(data: Switch, actor=Depends(kt)):
    with engine.begin() as db:
        old = db.execute(text("SELECT * FROM ai_bindings WHERE feature='intent' FOR UPDATE")).mappings().one()
        if old["revision"] != data.revision:
            raise HTTPException(409, "The selected AI changed. Refresh before switching.")
        if data.version_id and not ready(version(db,data.version_id)):
            raise HTTPException(409,"Test this version successfully before activation.")
        db.execute(text("UPDATE ai_bindings SET version_id=:v,revision=revision+1 WHERE feature='intent'"),
                   dict(v=data.version_id))
        audit(db,actor,f"Intent / {old['version_id'] or 'Off'} to {data.version_id or 'Off'}",data.version_id)
    return {"ok":True}


@router.put("/workspaces/{tenant}")
def approve(tenant: UUID, data: Approval, actor=Depends(kt)):
    with engine.begin() as db:
        if not db.scalar(text("SELECT 1 FROM workspaces WHERE id=:t AND status='active' FOR UPDATE"),dict(t=tenant)):
            raise HTTPException(404,"Workspace unavailable")
        if data.provider not in ("nvidia","openai") and not db.scalar(text(
                "SELECT 1 FROM ai_versions WHERE approval_scope=:scope"), dict(scope=data.provider)):
            raise HTTPException(422,"Unknown provider destination.")
        params=dict(t=tenant,**data.model_dump())
        rev=db.scalar(text("SELECT revision FROM ai_approvals WHERE workspace_id=:t AND provider=:provider"),params)
        if (rev or 0)!=data.revision:
            raise HTTPException(409,"Approval changed. Refresh to continue.")
        db.execute(text("""INSERT INTO ai_approvals(workspace_id,provider,enabled,daily_limit)
            VALUES(:t,:provider,:enabled,:daily_limit) ON CONFLICT(workspace_id,provider)
            DO UPDATE SET enabled=:enabled,daily_limit=:daily_limit,revision=ai_approvals.revision+1"""),params)
        audit(db,actor,f"{data.provider} / {'approved' if data.enabled else 'disabled'} / {data.daily_limit} daily",tenant=tenant)
    return {"ok":True}


@router.post("/versions/{vid}/simulate")
def simulate(vid: UUID, data: Sample, actor=Depends(kt)):
    from ai.routing import candidate, pick
    choices = SAMPLES
    with engine.connect() as db:
        spec = version(db,vid)
        if not ready(spec):
            raise HTTPException(409,"Test the connection first.")
        if data.connection_id:
            versions=db.execute(text("""SELECT v.id,v.graph,f.name FROM flow_versions v JOIN flows f
                ON f.published_version_id=v.id JOIN connections c ON c.id=v.connection_id
                JOIN ai_approvals a ON a.workspace_id=c.workspace_id
                JOIN workspaces w ON w.id=c.workspace_id
                JOIN channel_defaults cd ON cd.key=c.channel||'.'||c.provider
                LEFT JOIN channel_overrides co ON co.key=cd.key AND co.workspace_id=w.id
                WHERE c.id=:cid AND a.provider=:p AND a.enabled AND coalesce(co.enabled,cd.enabled)
                AND w.status='active' AND c.status <> 'ARCHIVED'"""),dict(cid=data.connection_id,p=spec["approval_scope"])).all()
            match,_=pick(versions,data.message.strip(),False)
            if match:
                return dict(status="keyword",name=match.name,elapsed_ms=0)
            choices=[candidate(v) for v in versions if candidate(v)]
            if not choices or len(choices)>30:
                raise HTTPException(422,"Select an approved channel with 1 to 30 published AI triggers.")
    result=classify(spec,data.message,choices)
    if result["selected"]:
        result["name"]=choices[int(result["selected"][1:])-1]["name"]
    return result
