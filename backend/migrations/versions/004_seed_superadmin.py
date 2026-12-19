"""Bootstrap the KT administrator only when a seed password is supplied."""
import os
import secrets

from alembic import op
from sqlalchemy import select

from core.models import users
from core.passwords import derive, passwords
from core.provision import provision_in_transaction

revision = "004_seed_superadmin"
down_revision = "003_passwords"
EMAIL = "superadmin@knowtifics.com"


def upgrade():
    password = os.getenv("YIMY_SEED_PASSWORD")
    if not password:
        return
    conn = op.get_bind()
    identity = select(users).where(users.c.issuer == "password", users.c.subject == EMAIL)
    existing = conn.execute(identity).first()
    if existing:
        if existing.is_platform_admin:
            return
        raise RuntimeError("Seed email already belongs to a customer. Review ownership first.")
    salt = secrets.token_bytes(16)
    hashed = derive(password, salt)
    # Insert directly so a competing registration cannot be promoted by an upsert.
    user_id = conn.scalar(users.insert().values(issuer="password", subject=EMAIL,
        display_name="KT Superadmin", is_platform_admin=True).returning(users.c.id))
    conn.execute(passwords.insert().values(user_id=user_id, salt=salt, password_hash=hashed))
    provision_in_transaction(conn, "password", EMAIL, "KT Superadmin", "Knowtifics")


def downgrade():
    # Preserve the account and any workspace data created since provisioning.
    pass
