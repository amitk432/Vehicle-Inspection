import threading
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session as Db

from ..core.config import SECURE_COOKIES, SESSION_HOURS
from ..core.security import COOKIE, audit, close_session, current_session, hash_password, open_session, require, verify_password
from ..db import models as m
from ..db.session import get_db

router = APIRouter(prefix="/api/auth", tags=["auth"])

# ponytail: in-process throttle; move to the DB if the API ever runs as several processes
_fails: dict[str, list[float]] = defaultdict(list)
WINDOW, LIMIT = 600, 6
_setup_lock = threading.Lock()


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=1, max_length=256)


class Setup(Credentials):
    display_name: str = Field(min_length=1, max_length=120)


class PasswordChange(BaseModel):
    current: str
    new: str = Field(min_length=10, max_length=256)


def user_out(u: m.User) -> dict:
    return {"id": u.id, "username": u.username, "display_name": u.display_name, "role": u.role}


def _set_cookie(resp: Response, token: str) -> None:
    resp.set_cookie(COOKIE, token, max_age=SESSION_HOURS * 3600, httponly=True, samesite="lax", secure=SECURE_COOKIES, path="/")


@router.get("/state")
def state(db: Db = Depends(get_db)):
    return {"needs_setup": db.scalar(select(func.count()).select_from(m.User)) == 0}


@router.post("/setup")
def setup(body: Setup, resp: Response, db: Db = Depends(get_db)):
    with _setup_lock:
        if db.scalar(select(func.count()).select_from(m.User)):
            raise HTTPException(409, "Setup already completed.")
        u = m.User(username=body.username.lower(), display_name=body.display_name, role="admin", password_hash=hash_password(body.password))
        db.add(u)
        db.flush()
        token, csrf = open_session(db, u)
        audit(db, u, "first_admin_created", "user", u.id)
        db.commit()
    _set_cookie(resp, token)
    return {"user": user_out(u), "csrf": csrf}


@router.post("/login")
def login(body: Credentials, resp: Response, db: Db = Depends(get_db)):
    key, t = body.username.lower(), time.monotonic()
    _fails[key] = [x for x in _fails[key] if t - x < WINDOW]
    if len(_fails[key]) >= LIMIT:
        raise HTTPException(429, "Too many attempts. Try again in a few minutes.")
    u = db.scalars(select(m.User).where(m.User.username == key)).first()
    if not u or not u.active or not verify_password(u.password_hash, body.password):
        _fails[key].append(t)
        raise HTTPException(401, "Incorrect username or password.")
    _fails.pop(key, None)
    token, csrf = open_session(db, u)
    audit(db, u, "login", "user", u.id)
    db.commit()
    _set_cookie(resp, token)
    return {"user": user_out(u), "csrf": csrf}


@router.post("/logout")
def logout(request: Request, resp: Response, sess=Depends(current_session), db: Db = Depends(get_db)):
    close_session(db, request.cookies.get(COOKIE))
    db.commit()
    resp.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(sess=Depends(current_session)):
    user, s = sess
    return {"user": user_out(user), "csrf": s.csrf}


@router.post("/password")
def change_password(body: PasswordChange, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    u = db.get(m.User, user.id)
    if not verify_password(u.password_hash, body.current):
        raise HTTPException(403, "Current password is incorrect.")
    u.password_hash = hash_password(body.new)
    audit(db, u, "password_changed", "user", u.id)
    db.commit()
    return {"ok": True}
