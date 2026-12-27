"""Stable process identifiers in the existing worker_health table."""
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from core.db import engine
from core.models import heartbeat

MAIN = 1
INSTAGRAM = 2
ACTIONS = 3
INTENT = 4


def beat(worker_id):
    with engine.begin() as conn:
        conn.execute(insert(heartbeat).values(id=worker_id, last_seen=func.now())
            .on_conflict_do_update(index_elements=["id"], set_={"last_seen": func.now()}))
