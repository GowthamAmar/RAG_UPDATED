# backend/vector_store.py

import os
import re
import threading

import chromadb

from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter

from settings import EMBEDDING_MODELS


CHROMA_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "chroma_db")
DEFAULT_MODEL = EMBEDDING_MODELS[0]

_embeddings = {}
_stores = {}

# One shared Chroma client + a lock. Without this, two requests arriving at the
# same time (e.g. the page loading documents and websites together) can crash
# while each tries to open the database.
_lock = threading.RLock()
_client = None


def get_client():
    global _client

    with _lock:
        if _client is None:
            host = os.getenv("CHROMA_HOST", "").strip()

            if host:
                # Production: a separate Chroma server
                _client = chromadb.HttpClient(
                    host=host,
                    port=int(os.getenv("CHROMA_PORT", "8000")),
                    ssl=os.getenv("CHROMA_SSL", "").lower() == "true",
                )
            else:
                # Development: local files
                os.makedirs(CHROMA_PATH, exist_ok=True)
                _client = chromadb.PersistentClient(path=CHROMA_PATH)

        return _client


def raw_store(model):
    """Chroma collection without an embedding model (enough for get / delete)."""
    return Chroma(collection_name=collection_name(model), client=get_client())


def collection_name(model):
    # Default model keeps the original collection name (existing data still works)
    if model == DEFAULT_MODEL:
        return "rag_documents"
    return "rag_documents__" + re.sub(r"[^a-zA-Z0-9]+", "_", model).strip("_")[:50]


def get_embedding_model(model=DEFAULT_MODEL):
    with _lock:
        if model not in _embeddings:
            print(f"Loading embedding model {model}...")
            _embeddings[model] = HuggingFaceEmbeddings(
                model_name=model,
                model_kwargs={"device": "cpu"},
                encode_kwargs={"normalize_embeddings": True},
            )
        return _embeddings[model]


def get_vectorstore(model=DEFAULT_MODEL):
    with _lock:
        if model not in _stores:
            _stores[model] = Chroma(
                collection_name=collection_name(model),
                client=get_client(),
                embedding_function=get_embedding_model(model),
            )
        return _stores[model]


def _where(user_id, source_filter="all", source=None):
    """Chroma filter that always restricts results to one user's data."""
    conditions = [{"user_id": user_id}]

    if source_filter == "documents":
        conditions.append({"type": "document"})
    elif source_filter == "web":
        conditions.append({"type": "web"})

    if source:
        conditions.append({"source": source})

    return conditions[0] if len(conditions) == 1 else {"$and": conditions}


def _splitter(cfg):
    return RecursiveCharacterTextSplitter(
        chunk_size=cfg["chunk_size"],
        chunk_overlap=cfg["chunk_overlap"],
    )


# ---------------------------------------------------------
# Indexing
# ---------------------------------------------------------

def create_vector_store(text, filename, cfg, user_id):
    if not text or not text.strip():
        raise Exception("No text found.")

    chunks = _splitter(cfg).split_text(text)

    if not chunks:
        raise Exception("No chunks created.")

    get_vectorstore(cfg["embedding_model"]).add_texts(
        texts=chunks,
        metadatas=[{"source": filename, "type": "document", "user_id": user_id} for _ in chunks],
    )

    print(f"{filename}: added {len(chunks)} chunks.")


def add_scraped_pages(scraped_pages, cfg, user_id, website_name="web"):
    if not scraped_pages:
        raise Exception("No pages were scraped.")

    splitter = _splitter(cfg)
    texts, metadatas = [], []

    for page in scraped_pages:
        page_text = page.get("text", "")
        if not page_text.strip():
            continue

        for chunk in splitter.split_text(page_text):
            texts.append(chunk)
            metadatas.append({
                "source": website_name,
                "url": page.get("url", ""),
                "type": "web",
                "user_id": user_id,
            })

    if not texts:
        raise Exception("No text found in scraped pages.")

    get_vectorstore(cfg["embedding_model"]).add_texts(texts=texts, metadatas=metadatas)

    print(f"Added {len(texts)} chunks from {len(scraped_pages)} web pages.")


# ---------------------------------------------------------
# Search  ->  (context_text, [sources])
# ---------------------------------------------------------

def search(query, cfg, user_id):
    store = get_vectorstore(cfg["embedding_model"])
    k = cfg["top_k"]

    kwargs = {"filter": _where(user_id, cfg["source_filter"])}

    if cfg["search_type"] == "mmr":
        docs = store.max_marginal_relevance_search(
            query,
            k=k,
            fetch_k=max(cfg["mmr_fetch_k"], k),
            lambda_mult=cfg["mmr_lambda"],
            **kwargs,
        )
    elif cfg["score_threshold"] > 0:
        pairs = store.similarity_search_with_relevance_scores(query, k=k, **kwargs)
        docs = [d for d, score in pairs if score >= cfg["score_threshold"]]
    else:
        docs = store.similarity_search(query, k=k, **kwargs)

    if not docs:
        return "", []

    parts, sources = [], []

    for doc in docs:
        url = doc.metadata.get("url")
        source = doc.metadata.get("source", "Unknown")
        label = url or source

        parts.append(f"Source: {label}\nContent: {doc.page_content}")

        if label not in sources:
            sources.append(label)

    return "\n\n".join(parts), sources


# ---------------------------------------------------------
# Delete a document from every embedding index
# ---------------------------------------------------------

def delete_document(filename, user_id):
    deleted = 0

    for model in EMBEDDING_MODELS:
        store = raw_store(model)
        data = store.get(where=_where(user_id, source=filename))
        ids = data.get("ids", [])

        if ids:
            store.delete(ids=ids)
            deleted += len(ids)

    print(f"Deleted {deleted} chunks belonging to {filename} (user {user_id})")
    return deleted > 0


# ---------------------------------------------------------
# List a user's scraped websites
# ---------------------------------------------------------

def list_websites(user_id):
    sites = {}

    for model in EMBEDDING_MODELS:
        store = raw_store(model)
        data = store.get(where=_where(user_id, "web"), include=["metadatas"])

        for meta in data.get("metadatas") or []:
            site = sites.setdefault(meta.get("source", "Unknown"), {"pages": set(), "chunks": 0})
            site["pages"].add(meta.get("url", ""))
            site["chunks"] += 1

    return [
        {"source": source, "pages": len(info["pages"]), "chunks": info["chunks"]}
        for source, info in sorted(sites.items())
    ]
