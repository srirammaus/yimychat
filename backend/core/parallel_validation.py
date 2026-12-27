"""Validate executable action topology and pin approved definitions on publish."""
import re
from collections import defaultdict

from fastapi import HTTPException
from .actions import catalog, enabled

KINDS = {"action", "background", "fork", "join"}
OUTCOMES = {"success", "business_error", "technical_error", "timeout"}


def validate_actions(db, app_id, nodes):
    if not any(n["type"] in KINDS for n in nodes):
        return {}
    if not enabled():
        raise HTTPException(422, "Business actions are disabled.")
    approved = catalog(db, app_id)
    by_id = {n["id"]: n for n in nodes}
    incoming = defaultdict(list)
    for node in nodes:
        for edge in node["branches"] + node["config"].get("options", []):
            if edge.get("to"):
                incoming[edge["to"]].append(node["id"])
    managed, pinned = set(), {}

    def check(ok, detail):
        if not ok:
            raise HTTPException(422, f"{n.get('title') or n['id']} - {detail}")

    for n in nodes:
        if n["type"] != "fork":
            continue
        edges = n["branches"]
        join = by_id.get(n["config"].get("joinId"))
        check(join and join["type"] == "join" and join["config"].get("forkId") == n["id"],
              "Select a matching join.")
        check(2 <= len(edges) <= 4, "Use two to four lanes.")
        lanes = [e.get("to") for e in edges]
        check(all(lanes) and len(set(lanes)) == len(lanes) and sorted(incoming[join["id"]]) == sorted(lanes),
              "Only this group's distinct lanes may enter its join.")
        names = set()
        for lid in lanes:
            lane = by_id.get(lid)
            check(lane and lane["type"] == "action" and lane["config"].get("forkId") == n["id"]
                  and incoming[lid] == [n["id"]] and len(lane["branches"]) == 1
                  and lane["branches"][0].get("to") == join["id"], "Repair the parallel lanes.")
            names.add(lane["config"].get("saveTo"))
        check(len(names) == len(lanes), "Give each lane a different result name.")
        managed.update([*lanes, join["id"]])

    for n in nodes:
        kind, cfg = n["type"], n["config"]
        if kind not in KINDS:
            continue
        check(not cfg.get("options"), "Unexpected action options.")
        check(len({b.get("key") for b in n["branches"]}) == len(n["branches"]), "Duplicate branch.")
        lane = kind == "action" and n["id"] in managed
        if kind != "fork":
            check("joinId" not in cfg, "Only a fork can define a join.")
        if kind == "join" or cfg.get("forkId"):
            check(n["id"] in managed, "Orphan lane or join.")
        if kind in ("action", "join") and not lane:
            check({b.get("key") for b in n["branches"]} == OUTCOMES and all(b.get("to") for b in n["branches"]),
                  "Connect success, rejection, technical error and timeout.")
        if kind == "background":
            check([b.get("key") for b in n["branches"]] == ["next"], "Expected one Next branch.")
        if kind in ("fork", "action", "background"):
            timeout = cfg.get("timeoutSeconds", 20)
            check(type(timeout) is int and 1 <= timeout <= 120, "Use a timeout of 1 to 120 seconds.")
        if kind not in ("action", "background"):
            continue
        spec = approved.get(cfg.get("actionKey"))
        check(spec, "Choose an approved action.")
        check(not lane or spec["readOnly"], "Parallel lanes must be read-only.")
        check(kind != "background" or spec["readOnly"] or spec["idempotent"],
              "Background writes require duplicate protection.")
        if kind == "action":
            name = cfg.get("saveTo", "")
            check(isinstance(name, str) and re.fullmatch("[a-zA-Z][a-zA-Z0-9_]{0,49}", name)
                  and name not in ("constructor", "prototype", "contact", "system"), "Choose a result name.")
        mapping = cfg.get("inputMap", [])
        check(isinstance(mapping, list) and all(isinstance(m, dict) and isinstance(m.get("name"), str)
              and isinstance(m.get("from"), str) and re.fullmatch(r"[\w.]+", m["from"]) for m in mapping)
              and sorted(m["name"] for m in mapping) == sorted(spec["inputs"]), "Map all required inputs.")
        pinned[n["id"]] = spec

    # Keep demo outputs out of live operations, even through a condition or saved variable.
    if len({spec["ref"].startswith("fixture:") for spec in pinned.values()}) > 1:
        raise HTTPException(422, "Use either demo or registered actions in a single flow.")
    # A cycle without a customer answer or delay could enqueue an unlimited number of calls.
    seen, stack = set(), set()
    def visit(key):
        if not key or key in seen or by_id[key]["type"] in ("ask", "choices", "delay", "end"):
            return
        if key in stack:
            raise HTTPException(422, "Break the immediate cycle before publishing actions.")
        stack.add(key)
        for edge in by_id[key]["branches"]:
            visit(edge.get("to"))
        stack.remove(key)
        seen.add(key)
    for key in by_id:
        visit(key)
    return pinned
