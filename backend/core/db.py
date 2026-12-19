from contextlib import contextmanager
from uuid import UUID

from sqlalchemy import create_engine, select, text

from .config import database_url
from .models import workspaces

engine = create_engine(database_url, pool_pre_ping=True)


@contextmanager
def tenant_session(tenant_id: UUID):
    """Caller must already have authorized this tenant. Yield a scoped transaction."""
    with engine.begin() as conn:
        route = conn.execute(select(workspaces.c.storage_route).where(
            workspaces.c.id == tenant_id, workspaces.c.status == "active"
        ).with_for_update(read=True)).scalar_one()
        if route != "shared":
            raise ValueError("Unconfigured tenant storage route")
        conn.execute(text("SET LOCAL ROLE yimy_tenant"))
        conn.execute(text("SELECT set_config('yimy.workspace_id', :id, true)"), {"id": str(tenant_id)})
        yield conn
