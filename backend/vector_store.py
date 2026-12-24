# Documents + vectors in PostgreSQL (pgvector), embeddings with fastembed (no PyTorch).
import gc
import math
import threading

import numpy as np
from fastembed import TextEmbedding
from fastembed.common.model_description import ModelSource, PoolingType
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy import text as sql

from db import get_db, init_db
from settings import EMBEDDING_MODELS

MPNET = "sentence-transformers/all-mpnet-base-v2"
if MPNET not in [m["model"] for m in TextEmbedding.list_supported_models()]:
    TextEmbedding.add_custom_model(
        model=MPNET, pooling=PoolingType.MEAN, normalization=True, dim=768,
        sources=ModelSource(hf="Xenova/all-mpnet-base-v2"),
        model_file="onnx/model_quantized.onnx",
    )

_lock = threading.RLock()
_loaded = (None, None)

init_db()  # users table must exist first
with get_db() as conn:
    conn.execute(sql("CREATE EXTENSION IF NOT EXISTS vector"))
    conn.execute(sql("""CREATE TABLE IF NOT EXISTS documents (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL, size BIGINT NOT NULL,
        modified TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, name))"""))
    conn.execute(sql("""CREATE TABLE IF NOT EXISTS chunks (
        id BIGSERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        model TEXT NOT NULL, source TEXT NOT NULL, url TEXT, type TEXT NOT NULL,
        content TEXT NOT NULL, embedding vector NOT NULL)"""))
    conn.execute(sql("CREATE INDEX IF NOT EXISTS chunks_owner ON chunks (user_id, model)"))


def _embed(model, texts):
    """Only one model stays in memory, to fit in 512 MB."""
    global _loaded
    with _lock:
        if _loaded[0] != model:
            _loaded = (None, None)
            gc.collect()
            _loaded = (model, TextEmbedding(model_name=model, threads=1))
        vectors = []
        for v in _loaded[1].embed(texts, batch_size=8):
            v = np.asarray(v, dtype=np.float32)
            vectors.append(v / (np.linalg.norm(v) or 1))
        return vectors


def _literal(v):
    return "[" + ",".join(f"{x:.7f}" for x in v) + "]"


def _splitter(cfg):
    return RecursiveCharacterTextSplitter(
        chunk_size=cfg["chunk_size"], chunk_overlap=cfg["chunk_overlap"])


def _insert(conn, model, user_id, rows):
    vectors = _embed(model, [r["content"] for r in rows])
    conn.execute(sql("""INSERT INTO chunks (user_id, model, source, url, type, content, embedding)
        VALUES (:user_id, :model, :source, :url, :type, :content, CAST(:embedding AS vector))"""),
        [{**r, "user_id": user_id, "model": model, "embedding": _literal(v)}
         for r, v in zip(rows, vectors)])


def create_vector_store(text, filename, cfg, user_id, size=0):
    chunks = _splitter(cfg).split_text((text or "").replace("\x00", ""))
    if not chunks:
        raise Exception("No text found.")
    with get_db() as conn:
        conn.execute(sql("INSERT INTO documents (user_id, name, size) VALUES (:u, :n, :s)"),
                     {"u": user_id, "n": filename, "s": size})
        _insert(conn, cfg["embedding_model"], user_id,
                [{"source": filename, "url": None, "type": "document", "content": c} for c in chunks])


def add_scraped_pages(scraped_pages, cfg, user_id, website_name="web"):
    splitter = _splitter(cfg)
    rows = [{"source": website_name, "url": p.get("url", ""), "type": "web", "content": c}
            for p in scraped_pages
            for c in splitter.split_text(p.get("text", "").replace("\x00", ""))]
    if not rows:
        raise Exception("No text found in scraped pages.")
    with get_db() as conn:
        _insert(conn, cfg["embedding_model"], user_id, rows)


def _mmr(query, vectors, k, lam):
    picked, left = [], list(range(len(vectors)))
    while left and len(picked) < k:
        def score(i):
            penalty = max((float(vectors[i] @ vectors[j]) for j in picked), default=0)
            return lam * float(vectors[i] @ query) - (1 - lam) * penalty
        best = max(left, key=score)
        picked.append(best)
        left.remove(best)
    return picked


def search(query, cfg, user_id):
    model, k, mmr = cfg["embedding_model"], cfg["top_k"], cfg["search_type"] == "mmr"
    q = _embed(model, [query])[0]
    kind = {"documents": "document", "web": "web"}.get(cfg["source_filter"])
    where = "user_id = :u AND model = :m" + (" AND type = :t" if kind else "")
    with get_db() as conn:
        rows = conn.execute(sql(f"""SELECT content, source, url,
            embedding <=> CAST(:q AS vector) AS distance, CAST(embedding AS text) AS vec
            FROM chunks WHERE {where} ORDER BY distance LIMIT :n"""),
            {"u": user_id, "m": model, "t": kind, "q": _literal(q),
             "n": max(cfg["mmr_fetch_k"], k) if mmr else k}).mappings().all()

    if mmr and rows:
        vectors = [np.array(r["vec"][1:-1].split(","), dtype=np.float32) for r in rows]
        rows = [rows[i] for i in _mmr(q, vectors, k, cfg["mmr_lambda"])]
    elif cfg["score_threshold"] > 0:
        # same relevance scale as the old Chroma setup
        rows = [r for r in rows if 1 - math.sqrt(2) * r["distance"] >= cfg["score_threshold"]]

    parts, sources = [], []
    for r in rows:
        label = r["url"] or r["source"]
        parts.append(f"Source: {label}\nContent: {r['content']}")
        if label not in sources:
            sources.append(label)
    return "\n\n".join(parts), sources


def delete_document(filename, user_id):
    with get_db() as conn:
        p = {"u": user_id, "n": filename}
        deleted = conn.execute(sql("DELETE FROM chunks WHERE user_id = :u AND source = :n"), p).rowcount
        conn.execute(sql("DELETE FROM documents WHERE user_id = :u AND name = :n"), p)
    return deleted > 0


def list_documents(user_id):
    with get_db() as conn:
        rows = conn.execute(sql("""SELECT name, size, EXTRACT(EPOCH FROM modified) AS modified
            FROM documents WHERE user_id = :u ORDER BY name"""), {"u": user_id}).mappings().all()
    return [{"name": r["name"], "size": r["size"], "modified": float(r["modified"])} for r in rows]


def list_websites(user_id):
    with get_db() as conn:
        rows = conn.execute(sql("""SELECT source, COUNT(DISTINCT url) AS pages, COUNT(*) AS chunks
            FROM chunks WHERE user_id = :u AND type = 'web'
            GROUP BY source ORDER BY source"""), {"u": user_id}).mappings().all()
    return [dict(r) for r in rows]
