import hashlib
import secrets

from fastapi import HTTPException
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import Column, ForeignKey, LargeBinary, MetaData, Table, Uuid, select

from .access import create_session
from .models import users
from .provision import provision_in_transaction

passwords = Table("passwords", MetaData(),
    Column("user_id", Uuid, ForeignKey(users.c.id, ondelete="CASCADE"), primary_key=True),
    Column("salt", LargeBinary, nullable=False),
    Column("password_hash", LargeBinary, nullable=False))


class Credentials(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: SecretStr


class Registration(Credentials):
    business: str = Field(min_length=1, max_length=120, pattern=r"\S")


def derive(password, salt):
    if not 8 <= len(password) <= 256:
        raise HTTPException(422, "Use 8 to 256 password characters")
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=67108864)


def authenticate(conn, data):
    email = data.email.lower()
    identity = select(users.c.id).where(users.c.issuer == "password", users.c.subject == email)
    password = data.password.get_secret_value()
    if isinstance(data, Registration):
        salt = secrets.token_bytes(16)
        hashed = derive(password, salt)
        # Serialize registrations for this address before provisioning any tenant.
        from sqlalchemy import text
        conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:email))"), {"email": email})
        if conn.scalar(identity):
            raise HTTPException(409, "This email is already registered")
        provision_in_transaction(conn, "password", email, email.split("@")[0], data.business.strip())
        conn.execute(passwords.insert().values(user_id=conn.scalar(identity), salt=salt, password_hash=hashed))
    else:
        row = conn.execute(select(passwords).where(passwords.c.user_id == identity.scalar_subquery())).first()
        hashed = derive(password, row.salt if row else bytes(16))
        if not row or not secrets.compare_digest(hashed, row.password_hash):
            raise HTTPException(401, "Invalid email or password")
    return create_session(conn, "password", email)
