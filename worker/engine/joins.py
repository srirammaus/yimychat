"""Durable fork and join. Serialize finalization on the group, never across network I/O."""
from datetime import timedelta
from uuid import uuid5

from sqlalchemy import select, func, case
from sqlalchemy.dialects.postgresql import insert

from core.models import action_calls as calls, action_groups as groups, connections, jobs, runs


def schedule(db, chat, version, run_id, revision, effects, now):
    scope = dict(workspace_id=chat.workspace_id, application_id=chat.application_id)
    account = db.scalar(select(connections.c.provider_account_id).where(connections.c.id == chat.connection_id))
    nodes = {n["id"]: n for n in version.graph["nodes"]}
    for node, inputs in effects:
        config = node["config"]
        lanes = [nodes[e["to"]] for e in node["branches"]] if node["type"] == "fork" else [node]
        gid = uuid5(run_id, f"{revision}:{node['id']}")
        wait = None if node["type"] == "background" else config.get("joinId", node["id"])
        db.execute(groups.insert().values(**scope, id=gid, account=account, run_id=run_id, revision=revision,
            node_id=node["id"], wait_node=wait, expected=len(lanes),
            deadline=now + timedelta(seconds=config.get("timeoutSeconds", 20))))
        for index, lane in enumerate(lanes):
            spec = version.capability_snapshot["actions"][lane["id"]]
            cfg = lane["config"]
            db.execute(calls.insert().values(**scope, run_id=run_id, group_id=gid, lane=index,
                action_id=spec["id"], operation_id=uuid5(gid, lane["id"]), definition=spec,
                result_key=cfg.get("saveTo"), status="pending",
                input_json={m["name"]: inputs.get(m["from"]) for m in cfg["inputMap"]}))


def cancel_wait(db, run, now):
    db.execute(groups.update().where(groups.c.run_id == run.id, groups.c.wait_node.is_not(None),
        groups.c.resumed_at.is_(None)).values(resumed_at=now))
    db.execute(runs.update().where(runs.c.id == run.id, runs.c.ended_at.is_(None))
               .values(status="cancelled", ended_at=now))


def settle(db, group, now, cancel=False):
    # Caller owns the group lock. Deadline wins over results arriving after it.
    if group.outcome:
        return
    if cancel or now >= group.deadline:
        uncertain = (calls.c.status == "running") & (calls.c.definition["readOnly"].astext == "false")
        db.execute(calls.update().where(calls.c.group_id == group.id, calls.c.status.in_(["pending","running"]))
                   .values(status=case((uncertain, "review"), else_="cancelled" if cancel else "timeout"),
                           error_code=case((uncertain, "verify_remote_write"), else_=None),
                           finished_at=now, lease_token=None))
    states = db.scalars(select(calls.c.status).where(calls.c.group_id == group.id)).all()
    if len(states) != group.expected or any(s in ("pending", "running") for s in states):
        return
    outcome = next((s for s in ("cancelled", "timeout", "technical_error", "business_error") if s in states), "success")
    if cancel:
        outcome = "cancelled"
    if "review" in states and outcome not in ("cancelled", "timeout"):
        outcome = "technical_error"
    db.execute(groups.update().where(groups.c.id == group.id).values(outcome=outcome, finished_at=now,
        resumed_at=now if cancel else None))
    if cancel and group.wait_node:
        db.execute(runs.update().where(runs.c.id == group.run_id, runs.c.revision == group.revision,
            runs.c.ended_at.is_(None)).values(status="cancelled", ended_at=now))
    if not group.wait_node or cancel:
        return
    run = db.execute(select(runs).where(runs.c.id == group.run_id)).one()
    db.execute(insert(jobs).values(workspace_id=group.workspace_id, application_id=group.application_id,
        conversation_id=run.conversation_id, kind="action_resume", status="pending", due_at=now,
        dedupe_key=f"resume:{group.id}", payload_json={"group": str(group.id),
        "version": str(run.flow_version_id)}).on_conflict_do_nothing())


def resume_group(db, run, chat, data):
    group = db.execute(select(groups).where(groups.c.id == data["group"], groups.c.run_id == run.id,
        groups.c.revision == run.revision, groups.c.wait_node == run.node_id,
        groups.c.resumed_at.is_(None)).with_for_update()).first()
    if not group or not group.outcome or data["version"] != str(run.flow_version_id):
        return
    account = db.scalar(select(connections.c.provider_account_id).where(connections.c.id == chat.connection_id))
    if account != group.account:
        cancel_wait(db, run, func.clock_timestamp())
        return
    values = {}
    for call in db.execute(select(calls).where(calls.c.group_id == group.id).order_by(calls.c.lane)):
        for field in call.definition["outputs"]:
            values[f"{call.result_key}.{field}"] = (call.result_json or {}).get(field, "") if group.outcome == "success" else ""
    db.execute(groups.update().where(groups.c.id == group.id).values(resumed_at=func.clock_timestamp()))
    return dict(outcome=group.outcome, values=values)
