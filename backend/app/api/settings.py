from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session as Db

from ..core.config import NIM_DEFAULT_MODEL, NIM_MODELS, NIM_PREFERRED
from ..core.security import audit, hash_password, require, seal, unseal
from ..db import models as m
from ..db.session import get_db, now
from ..vision import nim
from .auth import user_out

router = APIRouter(prefix="/api", tags=["settings"])


class Profile(BaseModel):
    display_name: str | None = Field(None, min_length=1, max_length=120)
    theme: Literal["system", "dark", "light"] | None = None


class NimIn(BaseModel):
    api_key: str | None = Field(None, min_length=20, max_length=200, pattern=r"^nvapi-[A-Za-z0-9_\-]+$")
    enabled: bool | None = None
    model: str | None = None


class NewUser(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    display_name: str = Field(min_length=1, max_length=120)
    role: Literal["admin", "inspector", "operator", "viewer"]
    password: str = Field(min_length=10, max_length=256)


class UserPatch(BaseModel):
    role: Literal["admin", "inspector", "operator", "viewer"] | None = None
    active: bool | None = None


def _settings(db: Db, uid: str) -> m.UserSettings:
    st = db.get(m.UserSettings, uid)
    if not st:
        st = m.UserSettings(user_id=uid)
        db.add(st)
        db.flush()
    return st


def _models(st: m.UserSettings) -> list[str]:
    """Vision models found by the last connection test; the configured default until a test has run."""
    found = (st.nim_last_test or {}).get("vision_models") or NIM_MODELS
    return found if (st.nim_model or NIM_DEFAULT_MODEL) in found else [st.nim_model or NIM_DEFAULT_MODEL, *found]


def _recommended(st: m.UserSettings) -> str | None:
    found = _models(st)
    return next((p for p in NIM_PREFERRED if p in found), None)


def _nim_out(st: m.UserSettings) -> dict:
    return {
        "configured": bool(st.nim_key_enc), "hint": st.nim_key_hint, "enabled": bool(st.nim_enabled and st.nim_key_enc),
        "model": st.nim_model or NIM_DEFAULT_MODEL, "models": _models(st), "recommended": _recommended(st), "last_test": st.nim_last_test,
        "policy": "Only plate-blurred vehicle crops are sent. Results are proposals that an inspector must confirm.",
    }


@router.get("/settings/profile")
def get_profile(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    st = _settings(db, user.id)
    db.commit()
    return {"user": user_out(user), "theme": st.theme}


@router.put("/settings/profile")
def put_profile(body: Profile, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    u, st = db.get(m.User, user.id), _settings(db, user.id)
    if body.display_name:
        u.display_name = body.display_name
    if body.theme:
        st.theme = body.theme
    db.commit()
    return {"user": user_out(u), "theme": st.theme}


@router.get("/settings/nim")
def get_nim(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    st = _settings(db, user.id)
    db.commit()
    return _nim_out(st)


@router.put("/settings/nim")
def put_nim(body: NimIn, user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    st = _settings(db, user.id)
    if body.api_key:
        st.nim_key_enc, st.nim_key_hint, st.nim_last_test = seal(body.api_key), f"nvapi-…{body.api_key[-4:]}", None
        audit(db, user, "nim_key_saved", "user", user.id)
    if body.model is not None:
        if body.model not in _models(st):
            raise HTTPException(422, "That model was not found to accept images on your key. Run Test & find vision models.")
        st.nim_model = body.model
    if body.enabled is not None:
        if body.enabled and not st.nim_key_enc:
            raise HTTPException(422, "Save an API key first.")
        st.nim_enabled = body.enabled
        audit(db, user, "nim_enabled" if body.enabled else "nim_disabled", "user", user.id)
    db.commit()
    return _nim_out(st)


@router.post("/settings/nim/test")
def test_nim(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    st = _settings(db, user.id)
    key = unseal(st.nim_key_enc) if st.nim_key_enc else None
    if not key:
        raise HTTPException(422, "No API key saved.")
    try:
        res = nim.test_key(key, st.nim_model or NIM_DEFAULT_MODEL)
        res["vision_models"] = nim.vision_models(key)
        found = res["vision_models"]
        if found and st.nim_model not in found:  # unset, or no longer callable on this key: use the best available
            st.nim_model = next((p for p in NIM_PREFERRED if p in found), found[0])
    except nim.NimError as e:
        res = {"ok": False, "error": str(e)}
    st.nim_last_test = res | {"at": now().isoformat()}
    db.commit()
    return _nim_out(st)


@router.delete("/settings/nim")
def delete_nim(user: m.User = Depends(require("viewer")), db: Db = Depends(get_db)):
    st = _settings(db, user.id)
    st.nim_key_enc = st.nim_key_hint = st.nim_last_test = None
    st.nim_enabled = False
    audit(db, user, "nim_key_removed", "user", user.id)
    db.commit()
    return _nim_out(st)


@router.get("/users")
def list_users(user: m.User = Depends(require("admin")), db: Db = Depends(get_db)):
    return [user_out(u) | {"active": u.active, "created_at": u.created_at} for u in db.scalars(select(m.User).order_by(m.User.created_at))]


@router.post("/users")
def create_user(body: NewUser, user: m.User = Depends(require("admin")), db: Db = Depends(get_db)):
    if db.scalars(select(m.User).where(m.User.username == body.username.lower())).first():
        raise HTTPException(409, "Username already exists.")
    u = m.User(username=body.username.lower(), display_name=body.display_name, role=body.role, password_hash=hash_password(body.password))
    db.add(u)
    db.flush()
    audit(db, user, "user_created", "user", u.id, role=body.role)
    db.commit()
    return user_out(u) | {"active": True}


@router.patch("/users/{uid}")
def patch_user(uid: str, body: UserPatch, user: m.User = Depends(require("admin")), db: Db = Depends(get_db)):
    u = db.get(m.User, uid)
    if not u:
        raise HTTPException(404, "User not found.")
    if u.id == user.id and (body.role not in (None, "admin") or body.active is False):
        raise HTTPException(422, "You cannot demote or deactivate yourself.")
    if body.role:
        u.role = body.role
    if body.active is not None:
        u.active = body.active
        if not body.active:
            db.query(m.Session).filter(m.Session.user_id == u.id).delete()
    audit(db, user, "user_updated", "user", u.id, role=u.role, active=u.active)
    db.commit()
    return user_out(u) | {"active": u.active}
