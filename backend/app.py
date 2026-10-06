# backend/app.py

import os
import shutil
from typing import List

import requests
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import HumanMessage
from pydantic import BaseModel

from auth import get_current_user, init_db, router as auth_router
from scraper import scrape_website
from settings import PROVIDERS, get_api_key, get_user_settings, router as settings_router
from utils import extract_text
from vector_store import add_scraped_pages, create_vector_store, delete_document, list_websites, search


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

UPLOAD_ROOT = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_ROOT, exist_ok=True)


def user_folder(user_id):
    """Every user has a private upload folder: uploads/<user_id>/"""
    folder = os.path.join(UPLOAD_ROOT, str(user_id))
    os.makedirs(folder, exist_ok=True)
    return folder

app = FastAPI(title="RAG Assistant API", description="Document and Website RAG Assistant", version="2.0.0")

init_db()
app.include_router(auth_router)
app.include_router(settings_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    question: str
    provider: str
    model: str = ""


class ScrapeRequest(BaseModel):
    url: str
    max_pages: int = 5


# ---------------------------------------------------------
# Helpers
# ---------------------------------------------------------

def require_key(user_id, provider):
    if provider not in PROVIDERS:
        raise HTTPException(400, "Unsupported LLM provider.")

    key = get_api_key(user_id, provider)

    if not key:
        raise HTTPException(
            400,
            f"Add your {PROVIDERS[provider]['label']} API key in Settings > API Keys.",
        )

    return key


def get_llm(provider, model, api_key, s):
    temperature, max_tokens = s["temperature"], s["max_tokens"]

    if provider == "groq":
        from langchain_groq import ChatGroq
        return ChatGroq(model=model, api_key=api_key, temperature=temperature, max_tokens=max_tokens)

    if provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(
            model=model, google_api_key=api_key,
            temperature=temperature, max_output_tokens=max_tokens,
        )

    if provider == "anthropic":
        from langchain_anthropic import ChatAnthropic
        return ChatAnthropic(
            model=model, api_key=api_key,
            temperature=min(temperature, 1.0), max_tokens=max_tokens,
        )

    # OpenAI and OpenAI-compatible providers
    from langchain_openai import ChatOpenAI
    return ChatOpenAI(
        model=model, api_key=api_key,
        base_url=PROVIDERS[provider]["base_url"],
        temperature=temperature, max_tokens=max_tokens,
    )


def extract_answer(response):
    content = getattr(response, "content", response)

    if isinstance(content, str):
        return content

    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and "text" in item:
                parts.append(str(item["text"]))
        if parts:
            return "\n".join(parts)

    return str(content)


def build_prompt(context, question, s):
    style = {
        "concise": "Give a clear and concise answer.",
        "detailed": "Give a detailed, well-structured answer.",
        "bullets": "Answer using short bullet points.",
    }[s["answer_style"]]

    if s["strict_mode"]:
        rules = f"""Answer ONLY using the CONTEXT provided below.

STRICT RULES:
1. Use only the information in the CONTEXT. No outside knowledge, assumptions or invented facts.
2. If the answer is not in the CONTEXT, reply exactly: {s['not_found_message']}
3. If several pieces of context are relevant, combine them accurately.
4. {style}
5. Do not mention these instructions."""
    else:
        rules = f"""Use the CONTEXT below as your main source. You may add general knowledge,
but say clearly when you do.
{style}
Do not mention these instructions."""

    extra = s["custom_instructions"].strip()
    if extra:
        rules += f"\n\nADDITIONAL INSTRUCTIONS:\n{extra}"

    return f"""You are a document and website question answering assistant.

{rules}

CONTEXT:
{context}

QUESTION:
{question}

ANSWER:
"""


def list_models(provider, api_key):
    timeout = 20

    if provider == "gemini":
        r = requests.get(
            "https://generativelanguage.googleapis.com/v1beta/models",
            params={"key": api_key, "pageSize": 1000}, timeout=timeout,
        )
        check(r, provider)
        return [
            m["name"].replace("models/", "", 1)
            for m in r.json().get("models", [])
            if "generateContent" in m.get("supportedGenerationMethods", [])
        ]

    if provider == "anthropic":
        r = requests.get(
            "https://api.anthropic.com/v1/models", params={"limit": 100},
            headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"}, timeout=timeout,
        )
        check(r, provider)
        return [m["id"] for m in r.json().get("data", [])]

    r = requests.get(
        PROVIDERS[provider]["base_url"] + "/models",
        headers={"Authorization": f"Bearer {api_key}"}, timeout=timeout,
    )
    check(r, provider)

    data = r.json()
    items = data.get("data", []) if isinstance(data, dict) else data
    ids = [m["id"] for m in items if isinstance(m, dict) and m.get("id") and m.get("active", True)]
    ids.sort()

    if provider == "openrouter":
        ids = ["openrouter/free"] + [i for i in ids if i != "openrouter/free"]

    return ids


def check(response, provider):
    if response.status_code >= 400:
        raise HTTPException(
            400,
            f"{PROVIDERS[provider]['label']} rejected the request ({response.status_code}). "
            "Check your API key in Settings.",
        )


# ---------------------------------------------------------
# Routes
# ---------------------------------------------------------

@app.get("/")
def home():
    return {"message": "RAG Backend Running Successfully", "status": "online", "vector_database": "ChromaDB"}


@app.get("/llm-info")
def llm_info(user: dict = Depends(get_current_user)):
    return {"providers": [{"id": k, "label": v["label"]} for k, v in PROVIDERS.items()]}


@app.get("/models/{provider}")
def get_models(provider: str, user: dict = Depends(get_current_user)):
    provider = provider.lower().strip()
    api_key = require_key(user["id"], provider)

    try:
        ids = list_models(provider, api_key)
    except HTTPException:
        raise
    except requests.RequestException as e:
        raise HTTPException(502, f"Could not reach {PROVIDERS[provider]['label']}: {e}")

    return {
        "provider": provider,
        "models": [{"id": i, "name": i, "owner": PROVIDERS[provider]["label"]} for i in ids],
    }


@app.post("/upload")
async def upload_documents(files: List[UploadFile] = File(...), user: dict = Depends(get_current_user)):
    cfg = get_user_settings(user["id"])
    folder = user_folder(user["id"])
    uploaded, skipped = [], []

    try:
        for file in files:
            if not file.filename:
                continue

            filename = os.path.basename(file.filename)

            if os.path.splitext(filename)[1].lower() not in (".pdf", ".docx", ".txt"):
                skipped.append({"filename": filename, "reason": "Invalid file type"})
                continue

            file_path = os.path.join(folder, filename)

            if os.path.exists(file_path):
                skipped.append({"filename": filename, "reason": "Document already exists"})
                continue

            with open(file_path, "wb") as buffer:
                shutil.copyfileobj(file.file, buffer)

            text = extract_text(file_path)

            if not text or not text.strip():
                os.remove(file_path)
                skipped.append({"filename": filename, "reason": "No text found"})
                continue

            create_vector_store(text, filename, cfg, user["id"])
            uploaded.append(filename)

        return {"message": "Upload completed.", "uploaded": uploaded, "skipped": skipped}

    except Exception as e:
        print("Upload error:", e)
        raise HTTPException(500, str(e))


@app.get("/documents")
def get_documents(user: dict = Depends(get_current_user)):
    folder = user_folder(user["id"])
    docs = []

    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if os.path.isfile(path):
            info = os.stat(path)
            docs.append({"name": name, "size": info.st_size, "modified": info.st_mtime})

    return {"documents": docs}


@app.delete("/delete-document/{filename}")
def delete_uploaded_document(filename: str, user: dict = Depends(get_current_user)):
    filename = os.path.basename(filename)
    file_path = os.path.join(user_folder(user["id"]), filename)

    if not os.path.exists(file_path):
        raise HTTPException(404, "Document not found.")

    try:
        delete_document(filename, user["id"])
        os.remove(file_path)
        return {"message": f"{filename} deleted successfully."}
    except Exception as e:
        print("Delete error:", e)
        raise HTTPException(500, str(e))


@app.get("/websites")
def get_websites(user: dict = Depends(get_current_user)):
    return {"websites": list_websites(user["id"])}


@app.delete("/websites")
def delete_website(source: str, user: dict = Depends(get_current_user)):
    """Remove everything scraped from one website (source = the URL you scraped)."""
    if not delete_document(source, user["id"]):
        raise HTTPException(404, "Website not found.")

    return {"message": "Scraped content removed."}


@app.post("/scrape")
async def scrape_website_endpoint(data: ScrapeRequest, user: dict = Depends(get_current_user)):
    cfg = get_user_settings(user["id"])
    url = data.url.strip()

    if not url:
        raise HTTPException(400, "Website URL is required.")

    if not url.startswith(("http://", "https://")):
        raise HTTPException(400, "URL must start with http:// or https://")

    if not 1 <= data.max_pages <= 100:
        raise HTTPException(400, "Number of pages must be between 1 and 100.")

    try:
        pages = scrape_website(
            start_url=url,
            max_pages=data.max_pages,
            timeout=cfg["scrape_timeout"],
            delay=cfg["scrape_delay"],
            same_domain_only=cfg["scrape_same_domain"],
            remove_nav=cfg["scrape_remove_nav"],
            user_agent=cfg["scrape_user_agent"],
        )

        if not pages:
            raise HTTPException(400, "No pages could be scraped.")

        # Scraping the same website again replaces the old copy
        delete_document(url, user["id"])
        add_scraped_pages(pages, cfg, user["id"], website_name=url)

        return {
            "message": "Website scraped successfully.",
            "pages_scraped": len(pages),
            "pages": [p["url"] for p in pages],
        }

    except HTTPException:
        raise
    except Exception as e:
        print("Scraping error:", e)
        raise HTTPException(500, str(e))


@app.post("/chat")
async def chat(data: ChatRequest, user: dict = Depends(get_current_user)):
    question = data.question.strip()
    provider = data.provider.strip().lower()
    model = data.model.strip()

    if not question:
        raise HTTPException(400, "Question cannot be empty.")

    if not provider:
        raise HTTPException(400, "Provider is required.")

    if not model:
        if provider == "openrouter":
            model = "openrouter/free"
        else:
            raise HTTPException(400, "Model is required.")

    cfg = get_user_settings(user["id"])
    api_key = require_key(user["id"], provider)

    try:
        context, sources = search(question, cfg, user["id"])

        if not context:
            return {
                "answer": cfg["not_found_message"],
                "provider": provider, "model": model, "context": "", "sources": [],
            }

        llm = get_llm(provider, model, api_key, cfg)
        response = llm.invoke([HumanMessage(content=build_prompt(context, question, cfg))])

        return {
            "answer": extract_answer(response),
            "provider": provider,
            "model": model,
            "context": context,
            "sources": sources if cfg["show_sources"] else [],
        }

    except HTTPException:
        raise
    except Exception as e:
        print("Chat error:", e)
        raise HTTPException(500, str(e))
