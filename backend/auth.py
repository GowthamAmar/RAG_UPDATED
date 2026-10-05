# backend/auth.py

import os
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "users.db")
SCHEMA_PATH = os.path.join(BASE_DIR, "schema.sql")

TOKEN_HOURS = 12
EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

router = APIRouter(prefix="/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)


# ---------------------------------------------------------
# Database
# ---------------------------------------------------------

@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        schema = f.read()
    with get_db() as conn:
        conn.executescript(schema)


# ---------------------------------------------------------
# Passwords + tokens
# ---------------------------------------------------------

def hash_password(password: str) -> str:
    return bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt()
    ).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(
            password.encode("utf-8"), password_hash.encode("utf-8")
        )
    except ValueError:
        return False


def get_secret() -> str:
    # Read lazily: load_dotenv() runs after this module is imported.
    secret = os.getenv("JWT_SECRET")
    if not secret:
        raise HTTPException(
            status_code=500,
            detail="JWT_SECRET is not configured in .env"
        )
    return secret


def create_token(user_id: int, email: str) -> str:
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=TOKEN_HOURS),
    }
    return jwt.encode(payload, get_secret(), algorithm="HS256")


# ---------------------------------------------------------
# Request models
# ---------------------------------------------------------

class SignupRequest(BaseModel):
    full_name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


# ---------------------------------------------------------
# Routes
# ---------------------------------------------------------

@router.post("/signup", status_code=201)
def signup(data: SignupRequest):

    full_name = data.full_name.strip()
    email = data.email.strip().lower()

    if not full_name:
        raise HTTPException(400, "Full name is required.")

    if not EMAIL_REGEX.match(email):
        raise HTTPException(400, "Enter a valid email address.")

    if len(data.password) < 8:
        raise HTTPException(400, "Password must be at least 8 characters.")

    # bcrypt only uses the first 72 bytes
    if len(data.password.encode("utf-8")) > 72:
        raise HTTPException(400, "Password must be 72 characters or fewer.")

    with get_db() as conn:
        exists = conn.execute(
            "SELECT 1 FROM users WHERE email = ?", (email,)
        ).fetchone()

        if exists:
            raise HTTPException(409, "An account with this email already exists.")

        cur = conn.execute(
            "INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)",
            (full_name, email, hash_password(data.password)),
        )
        user_id = cur.lastrowid

    return {
        "message": "Account created.",
        "token": create_token(user_id, email),
        "user": {"id": user_id, "full_name": full_name, "email": email},
    }


@router.post("/login")
def login(data: LoginRequest):

    email = data.email.strip().lower()

    with get_db() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()

        # Same message for unknown email and wrong password
        if not user or not verify_password(data.password, user["password_hash"]):
            raise HTTPException(401, "Incorrect email or password.")

        conn.execute(
            "UPDATE users SET last_login_at = datetime('now') WHERE id = ?",
            (user["id"],),
        )

    return {
        "token": create_token(user["id"], user["email"]),
        "user": {
            "id": user["id"],
            "full_name": user["full_name"],
            "email": user["email"],
        },
    }


# ---------------------------------------------------------
# Dependency: protect any endpoint with Depends(get_current_user)
# ---------------------------------------------------------

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
):
    if not credentials:
        raise HTTPException(401, "Not authenticated.")

    try:
        payload = jwt.decode(
            credentials.credentials, get_secret(), algorithms=["HS256"]
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Session expired. Please log in again.")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid token.")

    with get_db() as conn:
        user = conn.execute(
            "SELECT id, full_name, email FROM users WHERE id = ?",
            (int(payload["sub"]),),
        ).fetchone()

    if not user:
        raise HTTPException(401, "User no longer exists.")

    return dict(user)


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {"user": user}
