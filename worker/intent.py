"""One classification attempt per inbound event. No model I/O while holding locks."""
import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import UUID

from sqlalchemy import text

from ai.choices import choice_candidates
from ai.intent import classify
from ai.registry import ready
from ai.routing import branch, candidate, pick
from core.db import engine
from .heartbeat import beat, INTENT

WAIT = object()


def decision(db, job, chat, message, versions, reply):
    direct = pick(versions, reply, False)
    if direct[0]:
        return direct
    fallback = pick(versions, reply)
    eligible = {str(v.id):v for v in versions if candidate(v)}
    if not eligible or len(eligible)>30 or not reply or len(reply)>2000:
        return fallback
    result = _decide(db, job, chat, message, list(eligible))
    if result is WAIT:
        return WAIT
    selected = eligible.get(result)
    if not selected:
        return fallback
    trigger = next(n for n in selected.graph["nodes"] if n["type"]=="trigger")
    return selected, branch(trigger, "match")


def choice_decision(db, job, chat, message, run, config):
    ids = [item["id"] for item in config["options"]]
    if not config.get("aiIntent") or not 1 <= len(ids) <= 30:
        return None
    return _decide(db, job, chat, message, ids, run)


def _decide(db, job, chat, message, ids, run=None):
    run_id = run.id if run else None
    revision = run.revision if run else None
    access = db.execute(text("SELECT * FROM ai_intent_access")).first()
    if not access:
        return None
    previous = db.execute(text("SELECT * FROM ai_decisions WHERE message_id=:mid"),
                          dict(mid=message.id)).first()
    account = db.scalar(text("SELECT provider_account_id FROM connections WHERE id=:id"),dict(id=chat.connection_id))
    if previous:
        selected = previous.selected_option if run else str(previous.selected)
        if (previous.status=="matched" and selected in ids and previous.account==account
                and previous.choice_run_id == run_id and previous.choice_revision == revision
                and (not run or previous.candidates == ids)
                and previous.binding_revision==access.binding_revision
                and previous.approval_revision==access.approval_revision and previous.version_id==access.version_id):
            return selected
        db.execute(text("""UPDATE ai_decisions SET status='timeout',completed_at=clock_timestamp()
                    WHERE message_id=:mid AND status IN ('pending','running')"""),dict(mid=message.id))
        return None
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"),dict(k="intent:"+str(chat.workspace_id)))
    used = db.scalar(text("""SELECT count(*) FROM ai_decisions WHERE workspace_id=:w
        AND created_at>=date_trunc('day', now(),'UTC')"""),dict(w=chat.workspace_id))
    if used>=access.daily_limit:
        return None
    deadline=db.scalar(text("SELECT clock_timestamp()"))+timedelta(seconds=access.timeout_seconds+2)
    db.execute(text("""INSERT INTO ai_decisions
        (message_id,workspace_id,application_id,job_id,version_id,binding_revision,approval_revision,
         candidates,account,status,deadline,choice_run_id,choice_revision)
        VALUES(:m,:w,:a,:j,:v,:b,:r,cast(:ids AS jsonb),:account,'pending',:d,:run,:rev)"""),
        dict(m=message.id,w=chat.workspace_id,a=chat.application_id,j=job.id,v=access.version_id,
             b=access.binding_revision,r=access.approval_revision,ids=json.dumps(ids),run=run_id,rev=revision,
             account=account,d=deadline))
    # Keep the original due_at so later inbound jobs cannot overtake this message.
    db.execute(text("UPDATE jobs SET lease_until=:d WHERE id=:j AND lease_token=:token"),
               dict(d=deadline,j=job.id,token=job.lease_token))
    return WAIT


def authorized(db, row):
    return db.scalar(text("""SELECT 1 FROM ai_bindings b
        JOIN ai_versions v ON b.version_id=v.id
        JOIN ai_approvals a ON a.provider=v.approval_scope AND a.workspace_id=:w
        JOIN workspaces w ON w.id=a.workspace_id
        JOIN jobs j ON j.id=:j AND j.workspace_id=w.id AND j.application_id=:app
        JOIN conversations t ON t.id=j.conversation_id
        JOIN connections c ON c.id=t.connection_id AND c.application_id=:app
        JOIN channel_defaults cd ON cd.key=c.channel||'.'||c.provider
        LEFT JOIN channel_overrides co ON co.key=cd.key AND co.workspace_id=w.id
        WHERE b.feature='intent' AND b.revision=:b AND v.id=:v AND v.test_status='passed'
        AND a.enabled AND a.revision=:r AND w.status='active' AND coalesce(co.enabled,cd.enabled)
        AND j.status='running' AND j.lease_until=:deadline AND j.lease_until>clock_timestamp() AND t.owner_mode='bot'
        AND c.status='WORKING' AND c.identity_status='verified' AND c.provider_account_id=:account
        AND ((NOT :menu AND NOT EXISTS (SELECT 1 FROM runs WHERE conversation_id=t.id AND ended_at IS NULL))
            OR EXISTS (SELECT 1 FROM runs WHERE conversation_id=t.id AND application_id=:app
                AND id=:run AND revision=:rev AND ended_at IS NULL AND status='waiting'))"""),
        dict(deadline=row.deadline,w=row.workspace_id,j=row.job_id,app=row.application_id,b=row.binding_revision,v=row.version_id,
             r=row.approval_revision,account=row.account,menu=row.choice_run_id is not None,
             run=row.choice_run_id,rev=row.choice_revision))


def complete(db, row, status, selected=None, elapsed_ms=None, tokens=None):
    changed = db.execute(text("""UPDATE ai_decisions SET status=:s, selected=:selected, selected_option=:option,
        elapsed_ms=:ms,tokens=:tokens,completed_at=clock_timestamp()
        WHERE message_id=:mid AND status IN ('pending','running')"""),
        dict(s=status,selected=None if row.choice_run_id else selected,option=selected if row.choice_run_id else None,
             ms=elapsed_ms,tokens=tokens,mid=row.message_id)).rowcount
    if changed:
        db.execute(text("""UPDATE jobs SET lease_until=clock_timestamp() WHERE id=:j
            AND status='running' AND lease_until=:d"""),dict(j=row.job_id,d=row.deadline))


def descriptions_for(db, row):
    if row.choice_run_id:
        wait = db.execute(text("""SELECT r.node_id, v.graph FROM runs r
            JOIN flow_versions v ON v.id=r.flow_version_id
            WHERE r.id=:run AND r.revision=:rev AND v.workspace_id=:w AND v.application_id=:a"""),
            dict(run=row.choice_run_id,rev=row.choice_revision,w=row.workspace_id,a=row.application_id)).first()
        if wait:
            for node in wait.graph["nodes"]:
                if node["id"] == wait.node_id and node["type"] == "choices" and node["config"].get("aiIntent"):
                    choices = choice_candidates(node["config"])
                    if list(choices) == row.candidates:
                        return choices
        return {}
    versions=db.execute(text("""SELECT v.id,v.graph FROM flow_versions v
        JOIN flows f ON f.published_version_id=v.id
        JOIN conversations t ON t.connection_id=v.connection_id
        JOIN messages m ON m.conversation_id=t.id
        WHERE m.id=:mid AND v.workspace_id=:w AND v.application_id=:a AND v.id=ANY(:ids)"""),
        dict(mid=row.message_id,w=row.workspace_id,a=row.application_id,ids=[UUID(v) for v in row.candidates])).all()
    return {str(v.id):candidate(v) for v in versions}


def process_one():
    with engine.begin() as db:
        db.execute(text("""UPDATE ai_decisions SET status='timeout',completed_at=clock_timestamp()
            WHERE status IN ('pending','running') AND deadline <= now()"""))
        row=db.execute(text("""SELECT * FROM ai_decisions WHERE status='pending'
            ORDER BY deadline LIMIT 1 FOR UPDATE SKIP LOCKED""")).first()
        if not row:
            return False
        spec=db.execute(text("SELECT * FROM ai_versions WHERE id=:id"),dict(id=row.version_id)).mappings().one()
        if not authorized(db,row) or not ready(spec):
            complete(db,row,"unavailable")
            return True
        descriptions = descriptions_for(db, row)
        if any(not descriptions.get(key) for key in row.candidates):
            complete(db,row,"superseded")
            return True
        message=db.scalar(text("SELECT payload_json->>'text' FROM messages WHERE id=:mid"),dict(mid=row.message_id))
        db.execute(text("UPDATE ai_decisions SET status='running' WHERE message_id=:mid"),dict(mid=row.message_id))
        remaining=(row.deadline-db.scalar(text("SELECT clock_timestamp()"))).total_seconds()
    if remaining <= 0:
        return True
    try:
        result=classify(spec,message.strip(),[descriptions[key] for key in row.candidates],remaining)
        if result["selected"]:
            codes = {f"C{i}": value for i, value in enumerate(row.candidates, 1)}
            result["selected"] = codes[result["selected"]]
    except Exception as exc:
        logging.warning("Intent classification failed (%s)", type(exc).__name__)
        result = dict(status="invalid_response", selected=None)
    with engine.begin() as db:
        if not authorized(db,row) or db.scalar(text("SELECT clock_timestamp()"))>=row.deadline:
            result.update(status="superseded",selected=None)
        complete(db,row,**result)
    return True


def loop():
    try:
        return process_one()
    except Exception as exc:
        logging.error("Intent worker failure (%s)",type(exc).__name__)
        return False


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=3) as pool:
        pending=set()
        next_beat=0
        while True:
            if time.monotonic()>=next_beat:
                try:
                    beat(INTENT)
                except Exception as exc:
                    logging.error("Intent heartbeat failed (%s)", type(exc).__name__)
                next_beat=time.monotonic()+30
            pending={task for task in pending if not task.done()}
            if len(pending)<3:
                pending.add(pool.submit(loop))
            time.sleep(0.4)
