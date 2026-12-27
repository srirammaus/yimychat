import re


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


def pick(versions, text, defaults=True):
    candidates = []
    for version in versions:
        trigger = next(n for n in version.graph["nodes"] if n["type"] == "trigger")
        config = trigger["config"]
        if not config.get("enabled", True):
            continue
        hit = any(matches(text, config.get("match", "contains"), word.strip())
                  for word in config.get("keywords", []) if word.strip())
        if hit or (defaults and config.get("defaultReply")):
            target = branch(trigger, "match" if hit else "default")
            if target:
                candidates.append((not hit, config.get("priority", 1), str(version.id), version, target))
    return min(candidates)[3:] if candidates else (None, None)


def candidate(version):
    trigger = next(n for n in version.graph["nodes"] if n["type"] == "trigger")
    cfg = trigger["config"]
    if cfg.get("enabled", True) and cfg.get("aiIntent") and branch(trigger, "match"):
        return dict(name=cfg["intentName"],description=cfg["intentDescription"],examples=cfg["intentExamples"])
