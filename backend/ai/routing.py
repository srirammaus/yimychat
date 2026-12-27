import re


def branch(node, key):
    return next((edge.get("to") for edge in node["branches"] if edge.get("key") == key), None)


def fuzzy_match(actual, expected, operator, limit):
    # Rolling edit distance. Contains can start anywhere, prefix must start at zero.
    if not actual or not expected:
        return actual == expected
    limit = min(limit, len(expected) - 1)
    if operator == "equals" and abs(len(actual) - len(expected)) > limit:
        return False
    if operator == "starts_with":
        actual = actual[:len(expected) + limit]
    row = list(range(len(expected) + 1))
    for index, char in enumerate(actual, 1):
        next_row = [0 if operator == "contains" else index]
        for j, target in enumerate(expected, 1):
            next_row.append(min(row[j] + 1, next_row[-1] + 1, row[j-1] + (char != target)))
        row = next_row
        if operator != "equals" and row[-1] <= limit:
            return True
    return row[-1] <= limit


def condition_matches(value, rule):
    op = rule["operator"]
    if op == "is_set":
        return bool(str(value))
    check = "equals" if op == "not_equals" else op
    limit = rule.get("typos", 0)
    def hit(target):
        if matches(value, check, target):
            return True
        return bool(limit and fuzzy_match(str(value).casefold(), str(target).casefold(), check, limit))
    targets = rule.get("values", [rule.get("value", "")])
    combine = all if rule.get("valueMode") == "all" else any
    if op == "not_equals":
        return not any(hit(target) for target in targets)
    return combine(hit(target) for target in targets)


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
