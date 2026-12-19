from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from .models import conversations, jobs, messages


def enqueue(conn, row, sender, mid, body):
    tenant, cid = row.workspace_id, row.id
    scope = dict(workspace_id=tenant, application_id=row.application_id)
    conn.execute(insert(conversations).values(**scope, connection_id=cid,
        provider_contact_id=sender, owner_mode="bot").on_conflict_do_nothing())
    chat = conn.execute(select(conversations).where(conversations.c.connection_id == cid,
        conversations.c.provider_contact_id == sender).with_for_update()).one()
    msg = conn.scalar(insert(messages).values(**scope, conversation_id=chat.id,
        sequence=chat.next_sequence, connection_id=cid, direction="inbound", provider_event_id=mid,
        payload_json={"text":body}, delivery_state="received").on_conflict_do_nothing(
        index_elements=["connection_id", "provider_event_id"]).returning(messages.c.id))
    if msg:
        conn.execute(conversations.update().where(conversations.c.id == chat.id)
            .values(next_sequence=chat.next_sequence + 1))
        conn.execute(jobs.insert().values(**scope, conversation_id=chat.id, kind="inbound",
            payload_json={"message_id":str(msg)}, dedupe_key=f"inbound:{msg}",
            due_at=func.clock_timestamp(), status="pending"))
