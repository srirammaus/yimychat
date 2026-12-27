from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from .models import conversations, jobs, messages, runs


def enqueue(conn, row, sender, mid, body, *, meta_time=None):
    tenant, cid = row.workspace_id, row.id
    scope = dict(workspace_id=tenant, application_id=row.application_id)
    conn.execute(insert(conversations).values(**scope, connection_id=cid,
        provider_contact_id=sender, owner_mode="bot").on_conflict_do_nothing())
    chat = conn.execute(select(conversations).where(conversations.c.connection_id == cid,
        conversations.c.provider_contact_id == sender).with_for_update()).one()
    waiting = conn.scalar(select(runs.c.id).where(runs.c.conversation_id == chat.id,
        runs.c.ended_at.is_(None), runs.c.status == "waiting_action"))
    msg = conn.scalar(insert(messages).values(**scope, conversation_id=chat.id,
        during_action=bool(waiting), sequence=chat.next_sequence, connection_id=cid, direction="inbound", provider_event_id=mid,
        payload_json={"text":body}, delivery_state="received").on_conflict_do_nothing(
        index_elements=["connection_id", "provider_event_id"]).returning(messages.c.id))
    if msg:
        if meta_time is not None:
            from sqlalchemy import text
            conn.execute(text('''UPDATE conversations SET meta_last_inbound=greatest(meta_last_inbound,:ts)
                WHERE id=:cid'''), dict(ts=meta_time, cid=chat.id))
        conn.execute(conversations.update().where(conversations.c.id == chat.id)
            .values(next_sequence=chat.next_sequence + 1))
        if waiting:
            return
        conn.execute(jobs.insert().values(**scope, conversation_id=chat.id, kind="inbound",
            payload_json={"message_id":str(msg)}, dedupe_key=f"inbound:{msg}",
            due_at=func.clock_timestamp(), status="pending"))
