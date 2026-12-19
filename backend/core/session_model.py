"""Opaque browser sessions. Only token hashes are stored in PostgreSQL."""
from sqlalchemy import Column, DateTime, ForeignKey, MetaData, Table, Text, Uuid

from .models import users

sessions = Table(
    "auth_sessions", MetaData(),
    Column("token_hash", Text, primary_key=True),
    Column("user_id", Uuid, ForeignKey(users.c.id, ondelete="CASCADE"), nullable=False, index=True),
    Column("expires_at", DateTime(timezone=True), nullable=False, index=True),
)

