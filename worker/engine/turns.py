import logging
from uuid import uuid4
from sqlalchemy import func, select

from core.models import connections, conversations, flows, flow_versions, jobs, messages, runs
from .runtime import advance
from ai.choices import local_choice
from ..intent import choice_decision, decision, WAIT
from .joins import schedule, resume_group, cancel_wait
from core.actions import enabled


def turn(conn, job):
    chat = conn.execute(select(conversations).where(conversations.c.id == job.conversation_id,
        conversations.c.application_id == job.application_id).with_for_update()).one()
    run = conn.execute(select(runs).where(runs.c.conversation_id == chat.id,
        runs.c.ended_at.is_(None))).first()
    if chat.owner_mode != "bot":
        if run and run.status == "waiting_action" and job.kind == "action_resume":
            cancel_wait(conn, run, func.clock_timestamp())
        return
    data = job.payload_json
    reply = None
    completion = None
    if job.kind == "action_resume":
        if not run or run.status != "waiting_action":
            return
        completion = resume_group(conn, run, chat, data)
        if not completion:
            return
    elif run and run.status == "waiting_action":
        if job.kind == "inbound":
            conn.execute(messages.update().where(messages.c.id == data["message_id"],
                messages.c.conversation_id == chat.id).values(during_action=True))
        return
    elif job.kind == "timer":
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
        if reply is not None:
            node = next(n for n in version.graph["nodes"] if n["id"] == start)
            if node["type"] == "delay":
                return
            waiting = run.expected_choices_json or {}
            if node["type"] == "choices" and local_choice(node["config"], waiting, reply)[1]:
                try:
                    with conn.begin_nested():
                        selected = choice_decision(conn, job, chat, message, run, node["config"])
                except Exception as exc:
                    logging.warning("Choice recognition unavailable (%s)", type(exc).__name__)
                    selected = None
                if selected is WAIT:
                    return WAIT
                if selected:
                    reply = next((num for num, option in waiting.items()
                                  if num.isdecimal() and option["id"] == selected), reply)
    else:
        published = versions.join(flows, flows.c.published_version_id == flow_versions.c.id)
        versions = [v for v in conn.execute(published)
            if enabled() or not (v.capability_snapshot or {}).get("actions")]
        choice = decision(conn, job, chat, message, versions, reply)
        if choice is WAIT:
            return WAIT
        version, start = choice
        if not version:
            return

    now = conn.scalar(select(func.clock_timestamp()))
    effects = []
    state, output = advance(version.graph, start, run.variables_json if run else {}, now,
        effects=effects, completion=completion, resume=bool(run), reply=reply, choices=run.expected_choices_json if run else {})
    scope = dict(workspace_id=job.workspace_id, application_id=job.application_id, conversation_id=chat.id)
    revision = run.revision + 1 if run else 1
    run_id = run.id if run else uuid4()
    if run:
        conn.execute(runs.update().where(runs.c.id == run_id).values(**state, revision=revision))
    else:
        conn.execute(runs.insert().values(**scope, **state, id=run_id, revision=revision, flow_version_id=version.id))
    if effects:
        schedule(conn, chat, version, run_id, revision, effects, now)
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



