from uuid import uuid4
from sqlalchemy import func, select

from core.models import connections, conversations, flows, flow_versions, jobs, messages, runs
from .runtime import advance, select_trigger


def turn(conn, job):
    chat = conn.execute(select(conversations).where(conversations.c.id == job.conversation_id,
        conversations.c.application_id == job.application_id).with_for_update()).one()
    if chat.owner_mode != "bot":
        return
    run = conn.execute(select(runs).where(runs.c.conversation_id == chat.id,
        runs.c.ended_at.is_(None))).first()
    data = job.payload_json
    reply = None
    if job.kind == "timer":
        if not run or (str(run.id), run.revision, run.node_id) != (
                data["run_id"], data["revision"], data["node_id"]):
            return
    else:
        message = conn.execute(select(messages).where(messages.c.id == data["message_id"],
            messages.c.conversation_id == chat.id, messages.c.direction == "inbound")).one()
        reply = message.payload_json["text"].strip()

    versions = select(flow_versions).where(flow_versions.c.connection_id == chat.connection_id)
    if run:
        version = conn.execute(versions.where(flow_versions.c.id == run.flow_version_id)).one()
        start = run.node_id
        if reply is not None and next(n for n in version.graph["nodes"] if n["id"] == start)["type"] == "delay":
            return
    else:
        published = versions.join(flows, flows.c.published_version_id == flow_versions.c.id)
        version, start = select_trigger(conn.execute(published), reply)
        if not version:
            return

    now = conn.scalar(select(func.clock_timestamp()))
    state, output = advance(version.graph, start, run.variables_json if run else {}, now,
        resume=bool(run), reply=reply, choices=run.expected_choices_json if run else {})
    scope = dict(workspace_id=job.workspace_id, application_id=job.application_id, conversation_id=chat.id)
    revision = run.revision + 1 if run else 1
    run_id = run.id if run else uuid4()
    if run:
        conn.execute(runs.update().where(runs.c.id == run_id).values(**state, revision=revision))
    else:
        conn.execute(runs.insert().values(**scope, **state, id=run_id, revision=revision, flow_version_id=version.id))
    for offset, (step, text) in enumerate(output):
        mid = uuid4()
        conn.execute(messages.insert().values(**scope, id=mid, run_id=run_id, direction="outbound",
            sequence=chat.next_sequence + offset, connection_id=chat.connection_id, logical_reply_id=mid,
            payload_json={"text": text, "step": step}, delivery_state="queued"))
        conn.execute(jobs.insert().values(**scope, kind="send", created_at=func.clock_timestamp(), due_at=func.clock_timestamp(),
            payload_json={"message_id": str(mid)}, dedupe_key=f"send:{mid}", status="pending"))
    if output:
        conn.execute(conversations.update().where(conversations.c.id == chat.id)
            .values(next_sequence=chat.next_sequence + len(output)))
    if state["waiting_until"]:
        conn.execute(jobs.insert().values(**scope, kind="timer", due_at=state["waiting_until"],
            payload_json={"run_id": str(run_id), "revision": revision, "node_id": state["node_id"]},
            dedupe_key=f"timer:{run_id}:{revision}", status="pending"))



