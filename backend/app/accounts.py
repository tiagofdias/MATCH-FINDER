"""SQLite accounts and private preferences. No external identity provider required."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/account", tags=["account"])
COOKIE = "matchfinder_session"
TTL = 60 * 60 * 24 * 14


@contextmanager
def connect():
    path = Path(os.environ.get("MATCH_FINDER_DB", str(Path(__file__).parents[1] / "data" / "matchfinder.sqlite3")))
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.executescript('''
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL, password TEXT NOT NULL, preferences TEXT NOT NULL DEFAULT '{}');
        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS login_attempts (
          identity TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
    ''')
    try:
        with db:
            yield db
    finally:
        db.close()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    hashed = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1).hex()
    return salt + ":" + hashed


def check_origin(request):
    # Cookie-authenticated mutations must originate in the same application.
    origin = request.headers.get("origin")
    allowed = {str(request.base_url).rstrip("/"), os.environ.get("FRONTEND_URL", "http://localhost:5173"), "http://127.0.0.1:5173"}
    if request.headers.get("sec-fetch-site") == "cross-site" or (origin and origin not in allowed):
        raise HTTPException(403, "Origem não autorizada")


def current(request, db):
    token = request.cookies.get(COOKIE, "")
    return db.execute("SELECT users.* FROM users JOIN sessions ON users.id=sessions.user_id WHERE token=? AND expires>?", (digest(token), int(time.time()))).fetchone()


def public(user):
    return {"user": {"id": user["id"], "name": user["name"], "email": user["email"]}, "preferences": json.loads(user["preferences"])}


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=10, max_length=200)
    name: str = Field(default="", max_length=80)


class Preferences(BaseModel):
    favoriteTeams: list[str] = Field(default_factory=list, max_length=200)
    hiddenSports: list[str] = Field(default_factory=list, max_length=100)
    hiddenCompetitions: list[str] = Field(default_factory=list, max_length=1000)


@router.get("/me")
def me(request: Request):
    with connect() as db:
        user = current(request, db)
        return public(user) if user else {"user": None, "preferences": {}}


@router.post("/{action}")
def authenticate(action: str, credentials: Credentials, request: Request, response: Response):
    if action not in ("register", "login"):
        raise HTTPException(404)
    check_origin(request)
    email = credentials.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "Email inválido")
    with connect() as db:
        identity = digest((request.client.host if request.client else "local") + email)
        attempt = db.execute("SELECT * FROM login_attempts WHERE identity=?", (identity,)).fetchone()
        if attempt and attempt["expires"] > time.time() and attempt["attempts"] >= 10:
            raise HTTPException(429, "Demasiadas tentativas. Tente dentro de 15 minutos.")
        if action == "register":
            try:
                db.execute("INSERT INTO users(email,name,password) VALUES(?,?,?)", (email, credentials.name.strip() or email.split('@')[0], password_hash(credentials.password)))
                db.commit()
            except sqlite3.IntegrityError:
                raise HTTPException(409, "Não foi possível criar a conta com este email")
        user = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        stored = user["password"] if user else password_hash("invalid-password", "dummy-salt")
        valid = hmac.compare_digest(stored, password_hash(credentials.password, stored.split(':')[0]))
        if not user or not valid:
            count = attempt["attempts"] + 1 if attempt and attempt["expires"] > time.time() else 1
            db.execute("INSERT OR REPLACE INTO login_attempts VALUES(?,?,?)", (identity, count, int(time.time()) + 900))
            db.commit()
            raise HTTPException(401, "Email ou palavra-passe incorretos")
        db.execute("DELETE FROM login_attempts WHERE identity=?", (identity,))
        db.execute("DELETE FROM sessions WHERE expires<=?", (int(time.time()),))
        old = request.cookies.get(COOKIE)
        if old:
            db.execute("DELETE FROM sessions WHERE token=?", (digest(old),))
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions VALUES(?,?,?)", (digest(token), user["id"], int(time.time()) + TTL))
        response.set_cookie(COOKIE, token, httponly=True, secure=request.url.scheme == "https", samesite="lax", max_age=TTL, path="/")
        return public(user)


@router.delete("/session")
def logout(request: Request, response: Response):
    check_origin(request)
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE token=?", (digest(request.cookies.get(COOKIE, "")),))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.put("/preferences")
def preferences(payload: Preferences, request: Request):
    check_origin(request)
    values = payload.model_dump()
    if any(len(item) > 200 or not item.strip() for items in values.values() for item in items):
        raise HTTPException(422, "Preferência inválida")
    values = {key: sorted(set(items)) for key, items in values.items()}
    with connect() as db:
        user = current(request, db)
        if not user:
            raise HTTPException(401, "Inicie sessão")
        db.execute("UPDATE users SET preferences=? WHERE id=?", (json.dumps(values), user["id"]))
    return {"preferences": values}
