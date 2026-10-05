# backend/migrate_legacy.py
#
# One-time helper for data created BEFORE documents became per-user.
# Gives all old uploads, scraped pages and index entries to one account.
#
#   python migrate_legacy.py you@example.com

import os
import shutil
import sys

from langchain_chroma import Chroma

import auth
from settings import EMBEDDING_MODELS
from vector_store import CHROMA_PATH, collection_name

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_ROOT = os.path.join(BASE_DIR, "uploads")


def main(email):
    with auth.get_db() as conn:
        user = conn.execute("SELECT id FROM users WHERE email = ?", (email.lower(),)).fetchone()

    if not user:
        sys.exit(f"No user with email {email}")

    uid = user["id"]

    # 1. Move loose files in uploads/ into uploads/<id>/
    dest = os.path.join(UPLOAD_ROOT, str(uid))
    os.makedirs(dest, exist_ok=True)
    moved = 0

    for name in os.listdir(UPLOAD_ROOT):
        path = os.path.join(UPLOAD_ROOT, name)
        if os.path.isfile(path):
            shutil.move(path, os.path.join(dest, name))
            moved += 1

    # 2. Tag index entries that have no owner
    tagged = 0

    for model in EMBEDDING_MODELS:
        store = Chroma(collection_name=collection_name(model), persist_directory=CHROMA_PATH)
        data = store.get()
        ids, metas = [], []

        for i, meta in enumerate(data.get("metadatas") or []):
            if meta and "user_id" not in meta:
                ids.append(data["ids"][i])
                metas.append({**meta, "user_id": uid})

        if ids:
            store._collection.update(ids=ids, metadatas=metas)
            tagged += len(ids)

    print(f"Moved {moved} file(s) and assigned {tagged} index entries to {email}.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python migrate_legacy.py you@example.com")
    main(sys.argv[1])
