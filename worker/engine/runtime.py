"""Evaluate a published graph without database or network access."""
import re
from datetime import date, timedelta


def branch(node, key):
    return next((edge.get("to") for edge in node["branches"] if edge.get("key") == key), None)


def matches(value, operator, expected):
    actual = str(value).casefold()
    expected = str(expected).casefold()
    if operator == "whole_word":
        return bool(re.search(r"(?<!\w)" + re.escape(expected) + r"(?!\w)", actual))
    return {"contains": expected in actual, "starts_with": actual.startswith(expected),
            "equals": actual == expected, "not_equals": actual != expected,
            "is_set": bool(actual)}.get(operator, False)


def select_trigger(versions, text):
    candidates = []
    for version in versions:
        trigger = next(n for n in version.graph["nodes"] if n["type"] == "trigger")
        config = trigger["config"]
        if not config.get("enabled", True):
            continue
        hit = any(matches(text, config.get("match", "contains"), word.strip())
                  for word in config.get("keywords", []) if word.strip())
        if hit or config.get("defaultReply"):
            target = branch(trigger, "match" if hit else "default")
            if target:
                candidates.append((not hit, config.get("priority", 1), str(version.id), version, target))
    return min(candidates)[3:] if candidates else (None, None)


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


def advance(graph, start, variables, now, *, resume=False, reply=None, choices=None):
    nodes = {node["id"]: node for node in graph["nodes"]}
    values = dict(variables)
    output = []
    state = dict(node_id=start, variables_json=values, expected_choices_json={},
                 status="waiting", waiting_until=None, ended_at=None)

    def render(text):
        return re.sub(r"{{\s*([\w.]+)\s*}}", lambda m: str(values.get(m[1], "")), text)

    key = start
    if resume:
        node = nodes[key]
        config = node["config"]
        if reply is None:
            key = branch(node, "continue" if node["type"] == "delay" else "timeout")
        elif node["type"] == "choices":
            option = choices.get(reply)
            if option:
                values[config["saveTo"]] = option["id"]
                key = option["to"]
        elif valid_answer(reply, config, now.date()):
            values[config["saveTo"]] = reply
            key = branch(node, "valid")
        else:
            output.append(("ask", config.get("retryMessage") or "Please try again."))

    visited = set()
    while key:
        if key in visited:
            raise ValueError("Immediate graph cycle")
        visited.add(key)
        node = nodes[key]
        state["node_id"] = key
        config = node["config"]
        kind = node["type"]
        if kind == "end":
            break
        if kind in ("choices", "ask", "delay"):
            if kind == "delay":
                wait = timedelta(**{config["unit"]: config["amount"]})
            else:
                prompt = render(config["question"])
                if kind == "choices":
                    options = {str(i): item for i, item in enumerate(config["options"], 1)}
                    state["expected_choices_json"] = options
                    for index, option in options.items():
                        prompt += f"\n{index}. " + render(option["label"])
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

