"""Run from backend with python -m core.seed_accounts after Alembic migrations."""
from getpass import getpass
import secrets

from sqlalchemy import select, text

from .db import engine
from .models import users
from .passwords import derive, passwords
from .provision import provision_in_transaction


def seed(conn, email, name, business, platform, prompt=getpass):
    conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:email))"), {"email": email})
    row = conn.execute(select(users).where(users.c.issuer == "password", users.c.subject == email)).first()
    if row:
        if row.is_platform_admin != platform:
            raise SystemExit(f"{email} already exists with a different role. Review manually.")
        return "Already exists, unchanged"
    password = prompt(f"Choose a password for {email} (8-256 characters): ")
    if not 8 <= len(password) <= 256 or password != prompt("Confirm password: "):
        raise SystemExit("Invalid length or passwords do not match. Run again.")
    salt = secrets.token_bytes(16)
    user_id = conn.scalar(users.insert().values(issuer="password", subject=email,
        display_name=name, is_platform_admin=platform).returning(users.c.id))
    conn.execute(passwords.insert().values(user_id=user_id, salt=salt, password_hash=derive(password, salt)))
    provision_in_transaction(conn, "password", email, name, business)
    return "Created"


ACCOUNTS = [
    ("superadmin@knowtifics.com", "KT Superadmin", "Knowtifics", True),
    ("admin@knowtifics.com", "admin", "ABC", False),
]

if __name__ == "__main__":
    print("Target database", engine.url.host, engine.url.database)
    for account in ACCOUNTS:
        with engine.begin() as connection:
            result = seed(connection, *account)
        print(account[0], result)
