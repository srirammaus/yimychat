"""Authenticated account selection and signed Instagram webhook delivery."""
import hmac
import json
import os
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse, RedirectResponse
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from starlette.concurrency import run_in_threadpool

from providers import meta_instagram as meta
from .access import COOKIE, current_user, digest
from .channel_access import allowed, require_channel
from .db import engine, tenant_session
from .identity import observe
from .inbound import enqueue
from .models import connections
from .platform_admin import kt

KEY = "instagram.meta"
BASE = "/apps/{app_id}/instagram-meta"
frontend = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").rstrip("/")


class Selection(BaseModel):
    ticket: str
    account: str


def lookup(db, app):
    return db.execute(select(connections).where(connections.c.application_id==app,
        connections.c.provider=="meta", connections.c.channel=="instagram",
        connections.c.status!="ARCHIVED").with_for_update()).first()


def require_settings():
    if not meta.configured():
        raise HTTPException(503, "Ask your administrator to finish Meta Unified Login setup.")


def back(value):
    return RedirectResponse(frontend+"/channels#instagram-meta="+value, status_code=303,
                            headers={"Referrer-Policy":"no-referrer"})


def pending(request, app_id, ticket, consume=False):
    params = dict(hash=digest(ticket), sid=digest(request.cookies[COOKIE]), app=app_id)
    where = """ WHERE ticket_hash=:hash AND session_hash=:sid AND application_id=:app
                AND expires_at>now()"""
    with engine.begin() as db:
        data=db.scalar(text(("DELETE FROM meta_ig_login"+where+" RETURNING ciphertext") if consume
                            else ("SELECT ciphertext FROM meta_ig_login"+where)),params)
    if not data:
        raise HTTPException(409,"Login expired or belongs to another session. Start again.")
    details = meta.unseal(data)
    if details["app"]!=meta.setting("APP_ID") or details["config"]!=meta.setting("CONFIG_ID"):
        raise HTTPException(409,"The login configuration changed. Start again.")
    return details


def receive(payload):
    if not isinstance(payload,dict) or payload.get("object")!="instagram":
        return
    entries=payload.get("entry")
    if not isinstance(entries,list):
        return
    for entry in entries:
        if not isinstance(entry,dict) or not str(entry.get("id")).isdigit():
            continue
        account=str(entry["id"])
        items=[]
        now=datetime.now(timezone.utc)
        events=entry.get("messaging")
        if not isinstance(events,list):
            continue
        for event in events:
            try:
                msg=event["message"]
                sender=str(event["sender"]["id"])
                if (str(event["recipient"]["id"])!=account or not sender.isdigit() or sender==account
                        or msg.get("is_echo") or msg.get("is_self") or msg.get("is_deleted")
                        or msg.get("is_unsupported") or msg.get("admin_text")
                        or not isinstance(msg["mid"],str) or not msg["mid"]
                        or not isinstance(msg["text"],str) or not msg["text"].strip()):
                    continue
                ts=datetime.fromtimestamp(int(event["timestamp"])/1000,tz=timezone.utc)
                if now-timedelta(hours=24)<ts<=now+timedelta(minutes=1):
                    items.append((min(ts,now),sender,msg["mid"],msg["text"]))
            except (TypeError,AttributeError,ValueError,KeyError,OSError,OverflowError):
                continue
        if not items:
            continue
        with engine.connect() as db:
            route=db.execute(text("""SELECT c.workspace_id,c.application_id,c.id FROM connections c
                JOIN workspaces w ON w.id=c.workspace_id WHERE c.provider='meta' AND c.channel='instagram'
                AND c.provider_account_id=:account AND c.status='WORKING' AND w.status='active'
                AND w.storage_route='shared'"""),dict(account=account)).first()
        if not route:
            continue
        with tenant_session(route.workspace_id) as db:
            row=lookup(db,route.application_id)
            if (not row or row.id!=route.id or row.provider_account_id!=account or row.status!="WORKING"
                    or row.identity_status!="verified" or not allowed(db,route.workspace_id,KEY)):
                continue
            valid=db.scalar(text("""SELECT 1 FROM meta_ig_tokens WHERE connection_id=:cid
                AND (expires_at IS NULL OR expires_at>now())"""),dict(cid=row.id))
            if not valid:
                observe(db,row,"VERIFY")
                continue
            for ts,sender,mid,body in sorted(items,key=lambda item:item[0]):
                enqueue(db,row,sender,mid,body,meta_time=ts)


def routes(require_app):
    router=APIRouter()

    @router.get("/platform/instagram-meta")
    def setup(actor=Depends(kt)):
        return dict(configured=meta.configured(), redirect=meta.origin()+meta.CALLBACK,
                    webhook=meta.origin()+meta.WEBHOOK, missing=[k for k in (
                        "PUBLIC_URL","APP_ID","CONFIG_ID","APP_SECRET","VERIFY_TOKEN","TOKEN_KEY")
                        if not meta.setting(k)])

    @router.get(BASE)
    def status(app_id: UUID, tenant=Depends(require_app)):
        with tenant_session(tenant) as db:
            require_channel(db,tenant,KEY)
            row=lookup(db,app_id)
            return dict(configured=meta.configured(),id=row.id if row else None,
                        status=row.status if row else "DISCONNECTED",
                        username=row.config_json.get("username") if row else None,
                        account=row.provider_account_id if row else None)

    @router.post(BASE+"/login")
    def login(app_id: UUID, request: Request, tenant=Depends(require_app)):
        require_settings()
        with tenant_session(tenant) as db:
            require_channel(db,tenant,KEY)
        state=secrets.token_urlsafe(32)
        with engine.begin() as db:
            db.execute(text("DELETE FROM meta_ig_login WHERE expires_at<=now()"))
            db.execute(text("""INSERT INTO meta_ig_login(state_hash,session_hash,workspace_id,application_id,expires_at)
                VALUES(:state,:sid,:tenant,:app,now()+interval '10 minutes')"""),
                dict(state=digest(state),sid=digest(request.cookies[COOKIE]),tenant=tenant,app=app_id))
        return {"url":meta.login_url(state)}

    @router.get(meta.CALLBACK)
    def callback(state: str="", code: str=""):
        require_settings()
        with engine.begin() as db:
            row=db.execute(text("""DELETE FROM meta_ig_login WHERE state_hash=:s AND expires_at>now()
                    AND ticket_hash IS NULL RETURNING session_hash,workspace_id,application_id"""),
                    dict(s=digest(state))).first()
        if not row or not code:
            return back("cancelled")
        try:
            info=meta.exchange(code)
            if not info["accounts"]:
                return back("no_accounts")
            info["issued"]=int(datetime.now(timezone.utc).timestamp())
            sealed=meta.seal(info)
        except Exception:
            return back("failed")
        ticket=secrets.token_urlsafe(32)
        with engine.begin() as db:
            db.execute(text("""INSERT INTO meta_ig_login(state_hash,session_hash,workspace_id,application_id,
                expires_at,ticket_hash,ciphertext) VALUES(:s,:sid,:w,:a,now()+interval '5 minutes',:ticket,:data)"""),
                dict(s=digest(state),sid=row.session_hash,w=row.workspace_id,a=row.application_id,
                     ticket=digest(ticket),data=sealed))
        return back(ticket)

    @router.post(BASE+"/accounts")
    def accounts(app_id: UUID, request: Request, data: dict, tenant=Depends(require_app)):
        require_settings()
        with tenant_session(tenant) as db:
            require_channel(db,tenant,KEY)
        return pending(request,app_id,str(data.get("ticket","")))["accounts"]

    @router.post(BASE+"/connect")
    def connect(app_id: UUID, request: Request, data: Selection, tenant=Depends(require_app), user=Depends(current_user)):
        require_settings()
        with tenant_session(tenant) as db:
            require_channel(db,tenant,KEY)
        info=pending(request,app_id,data.ticket,True)
        selected=next((a for a in info.pop("accounts") if a["id"]==data.account),None)
        if not selected:
            raise HTTPException(403,"Choose an account shared during login.")
        try:
            with tenant_session(tenant) as db:
                require_channel(db,tenant,KEY)
                row=lookup(db,app_id)
                if row and row.provider_account_id!=data.account:
                    raise HTTPException(409,"Reconnect the original professional account for this application.")
                if not row:
                    row=db.execute(connections.insert().values(workspace_id=tenant,application_id=app_id,
                        channel="instagram",provider="meta",status="STARTING",config_json={},
                        capabilities_json=meta.PROFILE.modes).returning(connections)).one()
                db.execute(connections.update().where(connections.c.id==row.id).values(
                    config_json={"username":selected["username"]}))
                observe(db,row,"WORKING",data.account,user["id"])
                expires=(datetime.fromtimestamp(info["issued"]+info["lifetime"],timezone.utc)
                         if info["lifetime"]>0 else None)
                sealed=meta.seal(dict(info,account=data.account,connection=str(row.id)))
                db.execute(text("""INSERT INTO meta_ig_tokens(connection_id,workspace_id,application_id,ciphertext,expires_at)
                    VALUES(:c,:w,:a,:data,:expires) ON CONFLICT(connection_id) DO UPDATE
                    SET ciphertext=excluded.ciphertext, expires_at=excluded.expires_at"""),
                    dict(c=row.id,w=tenant,a=app_id,data=sealed,expires=expires))
                try:
                    subscribed=meta.subscribe(info["token"],data.account)
                except Exception:
                    subscribed=False
                if not subscribed:
                    raise HTTPException(409,"Meta could not subscribe this account. Check messages permissions and reconnect.")
                return {"id":row.id}
        except IntegrityError:
            raise HTTPException(409,"That Instagram account or application is already linked.") from None

    @router.post(BASE+"/{cid}/disconnect")
    def disconnect(app_id: UUID,cid: UUID,tenant=Depends(require_app),user=Depends(current_user)):
        with tenant_session(tenant) as db:
            row=lookup(db,app_id)
            if not row or row.id!=cid:
                raise HTTPException(404,"Unknown connection.")
            sealed=db.scalar(text("DELETE FROM meta_ig_tokens WHERE connection_id=:id RETURNING ciphertext"),dict(id=cid))
            observe(db,row,"DISCONNECTED",actor=user["id"])
            try:
                removed=bool(sealed and meta.subscribe(meta.unseal(sealed)["token"],row.provider_account_id,False))
            except Exception:
                removed=False
            return {"unsubscribed":removed}

    @router.get(meta.WEBHOOK)
    def verify(request: Request):
        q=request.query_params
        secret=meta.setting("VERIFY_TOKEN")
        if (not secret or q.get("hub.mode")!="subscribe" or not q.get("hub.challenge")
                or not secrets.compare_digest(q.get("hub.verify_token","").encode(),secret.encode())):
            raise HTTPException(403,"Verification failed")
        return PlainTextResponse(q["hub.challenge"])

    @router.post(meta.WEBHOOK)
    async def webhook(request: Request):
        secret=meta.setting("APP_SECRET")
        raw=bytearray()
        async for chunk in request.stream():
            if len(raw)+len(chunk)>2*1024*1024:
                raise HTTPException(413,"Webhook too large")
            raw.extend(chunk)
        expected="sha256="+hmac.digest(secret.encode(),raw,"sha256").hex()
        if not secret or not hmac.compare_digest(expected.encode(),request.headers.get("x-hub-signature-256","").encode()):
            raise HTTPException(403,"Invalid signature")
        try:
            payload=json.loads(raw)
        except ValueError:
            raise HTTPException(400,"Invalid JSON") from None
        await run_in_threadpool(receive,payload)
        return {"ok":True}

    return router
