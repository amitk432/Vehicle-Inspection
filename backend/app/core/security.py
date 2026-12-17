"""Local auth: Argon2id passwords, opaque session tokens, CSRF header, server-side roles, audit, secret sealing."""

import hashlib
import os
import secrets
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session as Db

from ..db import models as m
from ..db.session import get_db, now
from .config import ALLOWED_ORIGINS, DATA_DIR, SESSION_HOURS

COOKIE = "vi_session"
_ph = PasswordHasher()
RANK = {"viewer": 0, "operator": 1, "inspector": 2, "admin": 3}


def hash_password(pw: str) -> str:
    if len(pw) < 10:
        raise HTTPException(422, "Password must be at least 10 characters.")
    return _ph.hash(pw)


def verify_password(h: str, pw: str) -> bool:
    try:
        return _ph.verify(h, pw)
    except VerificationError:
        return False


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(db: Db, user: m.User) -> tuple[str, str]:
    token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
    db.add(m.Session(token_hash=_digest(token), user_id=user.id, csrf=csrf, expires_at=now() + timedelta(hours=SESSION_HOURS)))
    return token, csrf


def close_session(db: Db, token: str | None) -> None:
    if token:
        s = db.get(m.Session, _digest(token))
        if s:
            db.delete(s)


def _session(request: Request, db: Db) -> tuple[m.User, m.Session]:
    token = request.cookies.get(COOKIE)
    s = db.get(m.Session, _digest(token)) if token else None
    if not s or s.expires_at < now():
        raise HTTPException(401, "Sign in required.")
    user = db.get(m.User, s.user_id)
    if not user or not user.active:
        raise HTTPException(401, "Sign in required.")
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        if origin and origin not in ALLOWED_ORIGINS:
            raise HTTPException(403, "Origin not allowed.")
        if not secrets.compare_digest(request.headers.get("x-csrf-token", ""), s.csrf):
            raise HTTPException(403, "CSRF token missing or invalid.")
    return user, s


def current_session(request: Request, db: Db = Depends(get_db)) -> tuple[m.User, m.Session]:
    return _session(request, db)


def require(role: str):
    def dep(request: Request, db: Db = Depends(get_db)) -> m.User:
        user, _ = _session(request, db)
        if RANK[user.role] < RANK[role]:
            raise HTTPException(403, f"Requires {role} role.")
        return user

    return dep


def audit(db: Db, user: m.User | None, action: str, entity: str, entity_id: str | None, reason: str | None = None, **detail) -> None:
    db.add(m.Audit(user_id=user.id if user else None, action=action, entity=entity, entity_id=entity_id, reason=reason, detail=detail or None))


# --- secret sealing for API keys stored in the DB (never in .env) ---
_KEY_FILE = DATA_DIR / ".secret_key"


def _fernet() -> Fernet:
    if not _KEY_FILE.exists():
        fd = os.open(_KEY_FILE, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(Fernet.generate_key())
    return Fernet(_KEY_FILE.read_bytes())


def seal(text: str) -> bytes:
    return _fernet().encrypt(text.encode())


def unseal(blob: bytes) -> str | None:
    try:
        return _fernet().decrypt(blob).decode()
    except InvalidToken:
        return None


def user_nim_key(db: Db, user_id: str) -> tuple[str | None, m.UserSettings | None]:
    st = db.get(m.UserSettings, user_id)
    if not st or not st.nim_enabled or not st.nim_key_enc:
        return None, st
    return unseal(st.nim_key_enc), st

