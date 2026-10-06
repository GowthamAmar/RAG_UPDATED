# backend/migrate_sqlite_users.py
#
# One-time copy of accounts, settings and API keys from the old users.db (SQLite)
# into the database set in DATABASE_URL.
#
#   python migrate_sqlite_users.py            (uses ./users.db)
#   python migrate_sqlite_users.py path/to/users.db
#
# Keep the same JWT_SECRET, otherwise the copied API keys cannot be decrypted.

import os
import sys

from dotenv import load_dotenv
from sqlalchemy import create_engine, insert, select

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

import db


def main(path):
    if not os.path.exists(path):
        sys.exit(f"SQLite file not found: {path}")

    if "sqlite" in db.get_database_url():
        sys.exit("Set DATABASE_URL to your PostgreSQL database first.")

    db.init_db()
    source = create_engine("sqlite:///" + os.path.abspath(path))
    counts = {}

    with source.connect() as src, db.get_db() as dst:
        for table in (db.users, db.user_settings, db.api_keys):
            existing = dst.execute(select(table)).first()
            if existing:
                sys.exit(f"{table.name} already has data in the target database. Aborting.")

            rows = [dict(r) for r in src.execute(select(table)).mappings()]
            if rows:
                dst.execute(insert(table), rows)
            counts[table.name] = len(rows)

        # keep the id counter ahead of the copied ids (PostgreSQL)
        if dst.dialect.name == "postgresql":
            dst.exec_driver_sql(
                "SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1))"
            )

    print("Copied:", counts)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "users.db"))
