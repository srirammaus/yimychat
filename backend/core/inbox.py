"""Read-only channel inbox. No provider requests or session credentials."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func

from .channel_access import permitted_connection
from .db import tenant_session
from .models import connections, conversations, messages, action_calls, action_groups, runs


def routes(require_app):
    router = APIRouter(prefix="/apps/{app_id}/connections/{cid}/inbox")

    @router.get("")
    def inbox(app_id: UUID, cid: UUID, conversation: UUID | None = None,
              offset: int = Query(0, ge=0), before: int | None = None,
              tenant=Depends(require_app)):
        with tenant_session(tenant) as conn:
            c, t, m = connections.c, conversations.c, messages.c
            if not conn.scalar(select(c.id).where(c.workspace_id == tenant, c.application_id == app_id,
                    c.id == cid, c.status != "ARCHIVED", permitted_connection())):
                raise HTTPException(404, "Inbox unavailable")
            scope = (m.workspace_id == tenant, m.application_id == app_id, m.connection_id == cid)
            body = m.payload_json["text"].astext
            if conversation is not None:
                query = select(m.id, m.during_action, m.created_at, m.direction, m.delivery_state, m.sequence,
                               body.label("text")).where(*scope, m.conversation_id == conversation)
                if before is not None:
                    query = query.where(m.sequence < before)
                rows = conn.execute(query.order_by(m.sequence.desc()).limit(51)).mappings().all()
                a, g, r = action_calls.c, action_groups.c, runs.c
                activity = conn.execute(select(g.node_id, g.wait_node, g.outcome, a.status,
                    a.definition["name"].astext.label("name"), a.error_code, a.created_at, a.finished_at,
                    a.attempts).select_from(action_calls).join(action_groups, a.group_id == g.id)
                    .join(runs, r.id == g.run_id).join(conversations, t.id == r.conversation_id)
                    .where(t.id == conversation, t.connection_id == cid, t.application_id == app_id,
                           t.workspace_id == tenant).order_by(a.created_at.desc(), a.lane).limit(20)).mappings().all()
                return {"items": rows[:50][::-1], "more": len(rows) > 50, "activity": activity}

            latest = (select(m.conversation_id, m.created_at, m.direction,
                             func.left(body, 120).label("preview"))
                      .where(*scope).distinct(m.conversation_id)
                      .order_by(m.conversation_id, m.sequence.desc()).subquery())
            query = (select(t.id, t.provider_contact_id.label("contact"), latest.c.created_at,
                            latest.c.preview, latest.c.direction)
                     .join_from(conversations, latest, t.id == latest.c.conversation_id)
                     .where(t.workspace_id == tenant, t.application_id == app_id, t.connection_id == cid)
                     .order_by(latest.c.created_at.desc(), t.id).offset(offset).limit(26))
            rows = conn.execute(query).mappings().all()
            return {"items": rows[:25], "more": len(rows) > 25}

    return router
