"""Allow only pinned, operator-approved requests. No workflow-controlled URLs."""
import os
import time

import httpx
from core.registered_service import filtered, invoke, read_response


def fixture(key, data, operation):
    if key == "coverage":
        return {"available": data["city"].strip().casefold() == "chennai"}
    if key == "slots":
        return {"first": "10:00" if data["city"].strip().casefold() == "chennai" else ""}
    if key == "booking":
        return {"reference": "DEMO-" + str(operation)[:8]}
    if key in ("dispatch", "crm"):
        return {"accepted": True}
    raise ValueError("Unknown fixture")


def execute(call, seconds):
    spec, data = call.definition, call.input_json
    if any(not isinstance(v, str) or not v.strip() or len(v) > 2048 for v in data.values()):
        return "business_error", {}, "invalid_input"
    if spec["ref"].startswith("fixture:"):
        result = fixture(spec["ref"][8:], data, call.operation_id)
    elif spec.get("registryId"):
        from core.db import engine
        return invoke(engine, call.application_id, spec, data, call.operation_id, seconds)
    else:
        headers = {"Authorization": "Bearer " + os.environ[spec["tokenEnv"]],
                   "Idempotency-Key": str(call.operation_id)}
        read = spec["readOnly"]
        args = {"params": data} if read else {"json": data}
        deadline = time.monotonic() + min(seconds, 20)
        with httpx.stream("GET" if read else "POST", spec["ref"], headers=headers, timeout=min(seconds, 10),
                          trust_env=False, follow_redirects=False, **args) as response:
            outcome, result, error = read_response(response, deadline)
            if outcome != "success":
                return outcome, result, error
    return "success", filtered(spec["outputs"], result), None
