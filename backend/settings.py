# backend/settings.py  -  per-user RAG settings + provider API keys

import base64
import hashlib
import json
import os
from typing import Any, Dict

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from sqlalchemy import and_, delete, select

from auth import get_current_user, get_secret
from db import api_keys, get_db, upsert, user_settings


router = APIRouter(prefix="/settings", tags=["settings"])


# ---------------------------------------------------------
# Providers
# ---------------------------------------------------------

PROVIDERS = {
    "groq":       {"label": "Groq",           "env": "GROQ_API_KEY",       "base_url": "https://api.groq.com/openai/v1"},
    "gemini":     {"label": "Google Gemini",  "env": "GOOGLE_API_KEY",     "base_url": None},
    "openai":     {"label": "OpenAI",         "env": "OPENAI_API_KEY",     "base_url": "https://api.openai.com/v1"},
    "anthropic":  {"label": "Anthropic",      "env": "ANTHROPIC_API_KEY",  "base_url": None},
    "openrouter": {"label": "OpenRouter",     "env": "OPENROUTER_API_KEY", "base_url": "https://openrouter.ai/api/v1"},
    "mistral":    {"label": "Mistral",        "env": "MISTRAL_API_KEY",    "base_url": "https://api.mistral.ai/v1"},
    "deepseek":   {"label": "DeepSeek",       "env": "DEEPSEEK_API_KEY",   "base_url": "https://api.deepseek.com/v1"},
    "together":   {"label": "Together AI",    "env": "TOGETHER_API_KEY",   "base_url": "https://api.together.xyz/v1"},
    "xai":        {"label": "xAI (Grok)",     "env": "XAI_API_KEY",        "base_url": "https://api.x.ai/v1"},
}

EMBEDDING_MODELS = [
    "sentence-transformers/all-MiniLM-L6-v2",
    "sentence-transformers/all-mpnet-base-v2",
    "BAAI/bge-small-en-v1.5",
    "BAAI/bge-base-en-v1.5",
]


# ---------------------------------------------------------
# Settings schema
# ---------------------------------------------------------

DEFAULTS = {
    # model
    "temperature": 0.0,
    "max_tokens": 1024,
    # retrieval
    "top_k": 5,
    "search_type": "similarity",
    "mmr_fetch_k": 20,
    "mmr_lambda": 0.5,
    "score_threshold": 0.0,
    "source_filter": "all",
    # chunking / embeddings
    "chunk_size": 1000,
    "chunk_overlap": 200,
    "embedding_model": EMBEDDING_MODELS[0],
    # answer / prompt
    "strict_mode": True,
    "answer_style": "concise",
    "not_found_message": "Information not found in knowledge base.",
    "custom_instructions": "",
    "show_sources": True,
    # scraping
    "scrape_max_pages": 5,
    "scrape_timeout": 15,
    "scrape_delay": 0.0,
    "scrape_same_domain": True,
    "scrape_remove_nav": True,
    "scrape_user_agent": "Mozilla/5.0 (compatible; RAGBot/1.0)",
}

RANGES = {
    "temperature": (0, 2), "max_tokens": (16, 32000),
    "top_k": (1, 20), "mmr_fetch_k": (1, 100), "mmr_lambda": (0, 1),
    "score_threshold": (0, 1),
    "chunk_size": (100, 8000), "chunk_overlap": (0, 4000),
    "scrape_max_pages": (1, 100), "scrape_timeout": (1, 120), "scrape_delay": (0, 10),
}

CHOICES = {
    "search_type": ["similarity", "mmr"],
    "source_filter": ["all", "documents", "web"],
    "answer_style": ["concise", "detailed", "bullets"],
    "embedding_model": EMBEDDING_MODELS,
}


def clean(data: Dict[str, Any]) -> Dict[str, Any]:
    out = {}

    for key, default in DEFAULTS.items():
        value = data.get(key, default)

        try:
            if isinstance(default, bool):
                value = bool(value)
            elif isinstance(default, int):
                value = int(value)
            elif isinstance(default, float):
                value = float(value)
            else:
                value = str(value)
        except (TypeError, ValueError):
            raise HTTPException(400, f"Invalid value for {key}.")

        if key in RANGES:
            lo, hi = RANGES[key]
            if not lo <= value <= hi:
                raise HTTPException(400, f"{key.replace('_', ' ').capitalize()} must be between {lo} and {hi}.")

        if key in CHOICES and value not in CHOICES[key]:
            raise HTTPException(400, f"Invalid option for {key}.")

        out[key] = value

    if out["chunk_overlap"] >= out["chunk_size"]:
        raise HTTPException(400, "Chunk overlap must be smaller than chunk size.")

    if not out["not_found_message"].strip():
        out["not_found_message"] = DEFAULTS["not_found_message"]

    return out


def get_user_settings(user_id: int) -> Dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            select(user_settings.c.data).where(user_settings.c.user_id == user_id)
        ).first()

    if not row:
        return dict(DEFAULTS)

    try:
        return clean(json.loads(row[0]))
    except Exception:
        return dict(DEFAULTS)


# ---------------------------------------------------------
# API key storage (encrypted)
# ---------------------------------------------------------

def _fernet() -> Fernet:
    digest = hashlib.sha256(get_secret().encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def get_api_key(user_id: int, provider: str) -> str:
    with get_db() as conn:
        row = conn.execute(
            select(api_keys.c.key_encrypted).where(
                and_(api_keys.c.user_id == user_id, api_keys.c.provider == provider)
            )
        ).first()

    if row:
        try:
            return _fernet().decrypt(row[0].encode()).decode()
        except InvalidToken:
            pass

    # optional server-wide fallback
    return os.getenv(PROVIDERS[provider]["env"], "")


def mask(key: str) -> str:
    return key[:3] + "..." + key[-4:] if len(key) > 10 else "****"


# ---------------------------------------------------------
# Routes
# ---------------------------------------------------------

class ApiKeyRequest(BaseModel):
    api_key: str


def _check_provider(provider: str):
    if provider not in PROVIDERS:
        raise HTTPException(400, "Unsupported provider.")


@router.get("")
def read_settings(user: dict = Depends(get_current_user)):
    providers = []

    for pid, info in PROVIDERS.items():
        key = get_api_key(user["id"], pid)
        providers.append({
            "id": pid,
            "label": info["label"],
            "configured": bool(key),
            "masked": mask(key) if key else "",
        })

    return {
        "settings": get_user_settings(user["id"]),
        "defaults": DEFAULTS,
        "providers": providers,
        "embedding_models": EMBEDDING_MODELS,
    }


@router.put("")
def update_settings(data: Dict[str, Any], user: dict = Depends(get_current_user)):
    merged = clean({**get_user_settings(user["id"]), **data})

    with get_db() as conn:
        upsert(conn, user_settings, {"user_id": user["id"]}, {"data": json.dumps(merged)})

    return {"message": "Settings saved.", "settings": merged}


@router.post("/reset")
def reset_settings(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute(delete(user_settings).where(user_settings.c.user_id == user["id"]))
    return {"message": "Settings reset to defaults.", "settings": dict(DEFAULTS)}


@router.put("/api-key/{provider}")
def save_api_key(provider: str, data: ApiKeyRequest, user: dict = Depends(get_current_user)):
    _check_provider(provider)
    key = data.api_key.strip()

    if len(key) < 8:
        raise HTTPException(400, "That does not look like a valid API key.")

    encrypted = _fernet().encrypt(key.encode()).decode()

    with get_db() as conn:
        upsert(
            conn, api_keys,
            {"user_id": user["id"], "provider": provider},
            {"key_encrypted": encrypted},
        )

    return {"message": f"{PROVIDERS[provider]['label']} API key saved.", "masked": mask(key)}


@router.delete("/api-key/{provider}")
def delete_api_key(provider: str, user: dict = Depends(get_current_user)):
    _check_provider(provider)

    with get_db() as conn:
        conn.execute(
            delete(api_keys).where(
                and_(api_keys.c.user_id == user["id"], api_keys.c.provider == provider)
            )
        )

    return {"message": f"{PROVIDERS[provider]['label']} API key removed."}
