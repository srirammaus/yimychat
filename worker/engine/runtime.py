"""Evaluate a published graph without database or network access."""
import re
from datetime import date, timedelta


from ai.choices import local_choice
from ai.routing import branch, matches, pick as select_trigger


def valid_answer(text, config, today):
    kind = config.get("answerType", "text")
    validation = config.get("validation", {})
    rule = validation.get("rule", "none")
    value = validation.get("value")
    if not text:
        return False
    patterns = {"email": r"[^@\s]+@[^@\s]+\.[^@\s]+", "phone": r"\+?[0-9 -]{6,24}",
                "number": r"[+-]?\d+(?:\.\d+)?"}
    if kind in patterns and not re.fullmatch(patterns[kind], text):
        return False
    try:
        if kind == "date" or rule == "date_future":
            day = date.fromisoformat(text)
            if rule == "date_future":
                return 0 < (day - today).days <= int(value)
        if rule == "min_length":
            return len(text) >= int(value)
        if rule == "exact_length":
            return len(text) == int(value)
    except (TypeError, ValueError):
        return False
    return rule == "none"


def advance(graph, start, variables, now, *, resume=False, reply=None, choices=None, effects=None, completion=None):
    nodes = {node["id"]: node for node in graph["nodes"]}
    values = dict(variables)
    output = []
    state = dict(node_id=start, variables_json=values, expected_choices_json={},
                 status="waiting", waiting_until=None, ended_at=None)

    def render(text):
        return re.sub(r"{{\s*([\w.]+)\s*}}", lambda m: str(values.get(m[1], "")), text)

    key = start
    retrying = False
    if resume:
        node = nodes[key]
        config = node["config"]
        if completion is not None:
            values.update(completion["values"])
            key = branch(node, completion["outcome"])
        elif reply is None:
            key = branch(node, "continue" if node["type"] == "delay" else "timeout")
        else:
            # This JSON is scoped to the current wait. Only numbered keys are options.
            waiting = choices or {}
            menu = node["type"] == "choices"
            option = waiting.get(local_choice(config, waiting, reply)[0]) if menu else None
            if option:
                values[config["saveTo"]] = option["id"]
                key = option["to"]
            elif not menu and valid_answer(reply, config, now.date()):
                values[config["saveTo"]] = reply
                key = branch(node, "valid")
            elif config.get("invalidReplyMode") == "branch":
                key = branch(node, "invalid")
            else:
                count = waiting.get("_invalidReplies", 0) + 1
                limit = config.get("maxInvalidReplies")
                if limit is not None and count >= limit:
                    key = branch(node, "retry_limit")
                else:
                    retrying = True
                    if limit is not None:
                        state["expected_choices_json"]["_invalidReplies"] = count
                    message = config.get("retryMessage") or ("" if menu else "Please try again.")
                    if message.strip():
                        output.append((node["type"], message))

    visited = set()
    while key:
        if key in visited:
            raise ValueError("Immediate graph cycle")
        visited.add(key)
        node = nodes[key]
        state["node_id"] = key
        config = node["config"]
        kind = node["type"]
        if kind in ("action", "background", "fork"):
            effects.append((node, dict(values)))
            if kind == "background":
                key = branch(node, "next")
                continue
            state.update(status="waiting_action", node_id=config.get("joinId") if kind == "fork" else key)
            return state, output
        if kind == "end":
            break
        if kind in ("choices", "ask", "delay"):
            if kind == "delay":
                wait = timedelta(**{config["unit"]: config["amount"]})
            else:
                prompt = render(config["question"])
                if kind == "choices":
                    options = {str(i): dict(item, label=render(item["label"]))
                               for i, item in enumerate(config["options"], 1)}
                    state["expected_choices_json"].update(options)
                    for index, option in options.items():
                        prompt += f"\n{index}. " + option["label"]
                if not retrying or config.get("invalidReplyMode") != "message":
                    output.append((kind, prompt))
                wait = timedelta(minutes=config.get("timeoutMinutes", 30))
            state["waiting_until"] = now + wait
            return state, output
        if kind == "message":
            output.extend(("message", render(block["text"])) for block in config["blocks"])
            key = branch(node, "next")
        elif kind == "condition":
            checks = [matches(values.get(r["field"], ""), r["operator"], r.get("value", ""))
                      for r in config["rules"]]
            passed = all(checks) if config.get("matchAll", True) else any(checks)
            key = branch(node, "true" if passed else "false")
        else:
            raise ValueError("Unsupported node")
    state.update(status="completed", ended_at=now)
    return state, output

