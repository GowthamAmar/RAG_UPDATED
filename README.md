# RAG Assistant with Login and Settings

backend/   FastAPI + ChromaDB + SQLite
frontend/  login.html, index.html, script.js, settings.js, auth-guard.js, style.css

## Run
cd backend
pip install -r requirements.txt
copy .env.example .env   (set JWT_SECRET)
python -m uvicorn app:app --reload

Open frontend/login.html, sign up, then add API keys in Settings > API Keys.

## Upgrading from the shared-documents version
python migrate_legacy.py you@example.com
