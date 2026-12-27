"""Platform-approved services. Applications opt in through Business Actions."""
import json
import re
from time import monotonic
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr, StrictBool
from sqlalchemy import select, text

from ai.registry import vault
from .actions import disable_unused, enabled, lock_catalog, registry
from .db import engine
from .models import business_actions, platform_audit
from .platform_admin import kt
from .platform_ai import SafeRoute
from .registered_service import encrypt, endpoint, invoke


class RegistryRoute(SafeRoute):
    validation_message = "Check the application, action key, token and field definitions."


router = APIRouter(prefix="/platform/action-registry", route_class=RegistryRoute)
APPS = """SELECT a.id, a.workspace_id, a.name, w.name AS workspace
          FROM applications a JOIN workspaces w ON w.id=a.workspace_id
          WHERE w.status='active' AND w.storage_route='shared'"""


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    token: SecretStr


class Definition(Credentials):
    previous: UUID | None = None
    application_id: UUID
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{0,49}$")
    name: str = Field(min_length=1, max_length=100)
    url: str = Field(max_length=1024)
    readOnly: StrictBool
    idempotent: StrictBool = False
    inputs: list[str] = Field(max_length=32)
    outputs: dict[str, Literal["boolean", "number", "string"]] = Field(min_length=1, max_length=32)


class Availability(BaseModel):
    enabled: StrictBool


def audit(db, actor, tenant, rid, operation, outcome="success"):
    db.execute(platform_audit.insert().values(actor_user_id=actor, target_tenant_id=tenant,
        resource_type="business_action", resource_id=rid, operation=operation, outcome=outcome))


def secret(rid, data):
    try:
        return encrypt(rid, data.token.get_secret_value())
    except ValueError:
        raise HTTPException(422, "Check the server encryption key and supply a bearer token without spaces.") from None


def entry(db, rid):
    row = db.execute(text("""SELECT r.id, r.workspace_id, r.application_id, r.action_key, r.spec, r.enabled
        FROM business_action_registry r JOIN workspaces w ON w.id=r.workspace_id
        WHERE r.id=:id AND w.status='active' AND w.storage_route='shared'"""), {"id":rid}).first()
    if not row or row.spec.get("deleted"):
        raise HTTPException(404, "Action unavailable.")
    return row


@router.get("")
def index(actor=Depends(kt)):
    with engine.connect() as db:
        apps = db.execute(text(APPS + " ORDER BY w.name, a.name, a.id")).mappings().all()
        entries = db.execute(text("""SELECT r.id, r.application_id, r.action_key, r.spec, r.enabled, r.created_at
            FROM business_action_registry r JOIN workspaces w ON w.id=r.workspace_id
            WHERE w.status='active' AND w.storage_route='shared' ORDER BY r.action_key""")).mappings().all()
        return dict(applications=apps, entries=entries, enabled=enabled(), encryption_ready=vault() is not None)


@router.post("", status_code=201)
def register(data: Definition, actor=Depends(kt)):
    try:
        endpoint(data.url)
    except ValueError:
        raise HTTPException(422, "Use a public HTTPS URL on port 443 without credentials, query or fragment.") from None
    if data.key.startswith("demo_"):
        raise HTTPException(422, "Keys starting with demo_ are reserved.")
    if len(set(data.inputs)) != len(data.inputs) or any(
            not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,49}", key)
            or key in {"__proto__", "constructor", "prototype"} for key in [*data.inputs, *data.outputs]):
        raise HTTPException(422, "Use unique field names with letters, numbers and underscores.")
    spec = dict(name=data.name, ref=data.url, readOnly=data.readOnly,
                idempotent=data.readOnly or data.idempotent, inputs=data.inputs, outputs=data.outputs)
    aid, rid = data.application_id, uuid4()
    token = secret(rid, data)
    with engine.begin() as db:
        tenant = db.execute(text(APPS + " AND a.id=:app"), {"app":aid}).first()
        if not tenant:
            raise HTTPException(404, "Application unavailable.")
        lock_catalog(db, aid)
        try:
            reserved = registry(aid)
        except (ValueError, KeyError, TypeError, AttributeError):
            raise HTTPException(422, "Check the server action registry configuration.") from None
        key = data.key
        if data.previous:
            source = entry(db, data.previous)
            if source.application_id != aid or source.action_key != key:
                raise HTTPException(409, "The original application and key must match.")
            family = source.spec.get("family", str(source.id))
            root = source.spec.get("rootKey", key)
            versions = db.execute(text("""SELECT action_key, spec FROM business_action_registry
                WHERE application_id=:app"""), dict(app=aid)).all()
            taken = set(reserved) | {v.action_key for v in versions}
            taken.update(db.scalars(select(business_actions.c.action_key).where(
                business_actions.c.application_id == aid)))
            version = max((v.spec["version"] for v in versions if v.spec.get("family") == family), default=1)
            while key in taken:
                version += 1
                suffix = "_v" + str(version)
                key = root[:50-len(suffix)] + suffix
            spec.update(family=family, rootKey=root, version=version, previous=source.action_key)
        if key in reserved or db.scalar(select(business_actions.c.id).where(
                business_actions.c.application_id == aid, business_actions.c.action_key == key)):
            raise HTTPException(409, "This key is already in use. Choose a new key.")
        saved = db.scalar(text("""INSERT INTO business_action_registry
            (id,workspace_id,application_id,action_key,spec,encrypted_token)
            VALUES (:id,:tenant,:app,:key,CAST(:spec AS jsonb),:token)
            ON CONFLICT (application_id,action_key) DO NOTHING RETURNING id"""),
            dict(id=rid, tenant=tenant.workspace_id, app=aid, key=key, spec=json.dumps(spec), token=token))
        if not saved:
            raise HTTPException(409, "This key is already registered. Choose a new key.")
        audit(db, actor, tenant.workspace_id, rid, "version_action" if data.previous else "register_action")
    return {"id":rid, "key":key}


@router.post("/{rid}/token")
def replace_token(rid: UUID, data: Credentials, actor=Depends(kt)):
    with engine.begin() as db:
        row = entry(db, rid)
        lock_catalog(db, row.application_id)
        entry(db, rid)
        db.execute(text("UPDATE business_action_registry SET encrypted_token=:token WHERE id=:id"),
                   dict(id=rid, token=secret(rid, data)))
        audit(db, actor, row.workspace_id, rid, "replace_action_token")
    return {"id":rid}


@router.post("/{rid}/availability")
def availability(rid: UUID, data: Availability, actor=Depends(kt)):
    with engine.begin() as db:
        row = entry(db, rid)
        lock_catalog(db, row.application_id)
        entry(db, rid)
        if not data.enabled and db.scalar(select(business_actions.c.id).where(
                business_actions.c.application_id == row.application_id,
                business_actions.c.action_key == row.action_key, business_actions.c.enabled)):
            disable_unused(db, row.application_id, False, row.action_key)
        db.execute(text("UPDATE business_action_registry SET enabled=:active WHERE id=:id"),
                   dict(id=rid, active=data.enabled))
        audit(db, actor, row.workspace_id, rid, "enable_action" if data.enabled else "disable_action")
    return {"id":rid}


@router.post("/{rid}/delete")
def delete_action(rid: UUID, actor=Depends(kt)):
    with engine.begin() as db:
        row = entry(db, rid)
        lock_catalog(db, row.application_id)
        entry(db, rid)
        if db.scalar(select(business_actions.c.id).where(
                business_actions.c.application_id == row.application_id,
                business_actions.c.action_key == row.action_key, business_actions.c.enabled)):
            disable_unused(db, row.application_id, False, row.action_key)
        # Preserve the immutable key and configuration history, discard the credential.
        db.execute(text("""UPDATE business_action_registry SET enabled=false, encrypted_token='',
            spec=spec || jsonb_build_object('deleted', true) WHERE id=:id"""), dict(id=rid))
        audit(db, actor, row.workspace_id, rid, "delete_action")
    return {"id":rid}


class Preview(BaseModel):
    values: dict[str, str]
    confirmWrite: StrictBool = False


@router.post("/{rid}/preview")
def preview(rid: UUID, data: Preview, actor=Depends(kt)):
    return run_test(rid, data.values, actor, data.confirmWrite, True)


@router.post("/{rid}/test")
def test_lookup(rid: UUID, data: dict[str, str], actor=Depends(kt)):
    return run_test(rid, data, actor, False, False)


def run_test(rid, data, actor, confirmed, preview):
    with engine.connect() as db:
        row = entry(db, rid)
    if not enabled() or not row.enabled or (not row.spec["readOnly"] and not confirmed):
        raise HTTPException(409, "Enable the action and confirm any real POST request first.")
    if set(data) != set(row.spec["inputs"]) or any(not v.strip() or len(v) > 2048 for v in data.values()):
        raise HTTPException(422, "Supply sample values for every declared input.")
    spec = dict(row.spec, registryId=str(rid), key=row.action_key)
    start = monotonic()
    details = {"status": None, "response": None}
    try:
        outcome, _, _ = invoke(engine, row.application_id, spec, data, uuid4(), 10, details)
    except Exception:
        # Transport errors and remote responses may contain credentials or query values.
        outcome = "technical_error"
    details.update(elapsedMs=round((monotonic()-start)*1000), passed=outcome == "success")
    with engine.begin() as db:
        audit(db, actor, row.workspace_id, rid, "test_action", "success" if outcome == "success" else "failure")
    if preview:
        return details
    if outcome != "success":
        raise HTTPException(502, "Lookup failed. Check the endpoint, token, inputs and response types.")
    return {"verified":list(row.spec["outputs"])}
