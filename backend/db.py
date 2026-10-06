# backend/db.py  -  SQL database layer (PostgreSQL in production)

import os
from contextlib import contextmanager

from sqlalchemy import (
    Column, DateTime, ForeignKey, Integer, MetaData, PrimaryKeyConstraint,
    String, Table, Text, and_, create_engine, func, insert, update,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

metadata = MetaData()

users = Table(
    "users", metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("full_name", String(255), nullable=False),
    Column("email", String(255), nullable=False, unique=True),
    Column("password_hash", String(255), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    Column("last_login_at", DateTime(timezone=True)),
)

user_settings = Table(
    "user_settings", metadata,
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("data", Text, nullable=False, server_default="{}"),
    Column("updated_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
)

api_keys = Table(
    "api_keys", metadata,
    Column("user_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    Column("provider", String(50), nullable=False),
    Column("key_encrypted", Text, nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False, server_default=func.now()),
    PrimaryKeyConstraint("user_id", "provider"),
)

_engine = None


def get_database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()

    if not url:
        print("WARNING: DATABASE_URL is not set. Using a local SQLite file. "
              "This is for development only - set DATABASE_URL to PostgreSQL in production.")
        return "sqlite:///" + os.path.join(BASE_DIR, "users.db")

    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]

    return url


def get_engine():
    global _engine

    if _engine is None:
        url = get_database_url()
        options = {"pool_pre_ping": True}

        if not url.startswith("sqlite"):
            options.update(pool_size=10, max_overflow=20, pool_recycle=1800)

        _engine = create_engine(url, **options)

    return _engine


def init_db():
    """Create the tables if they do not exist yet."""
    metadata.create_all(get_engine())


@contextmanager
def get_db():
    """One transaction: commits on success, rolls back on any error."""
    with get_engine().begin() as conn:
        yield conn


def upsert(conn, table, keys: dict, values: dict):
    """Portable update-or-insert (works on PostgreSQL, MySQL and SQLite)."""
    condition = and_(*[table.c[k] == v for k, v in keys.items()])

    result = conn.execute(
        update(table).where(condition).values(**values, updated_at=func.now())
    )

    if result.rowcount == 0:
        conn.execute(insert(table).values(**keys, **values))
