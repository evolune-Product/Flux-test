"""
Saved API profiles — "the API I am testing", saved once and used everywhere.
────────────────────────────────────────────────────────────────────────────
A profile is a name, a base URL and how to authenticate. The credentials are
encrypted at rest (see target_auth.py) and are NEVER returned to the client:
after saving, a module refers to the profile as
    {"type": "profile", "profile_id": "..."}
and the server resolves that to real credentials only at the moment it sends a
request (target_auth.resolve_auth). So the secret is typed once, and from then on
it is not in the browser, not in localStorage and not in saved flows or suites.

Follows shield_vault.py: reuses backend.py's Base / engine / get_db /
verify_token, and is included near the bottom of backend.py.

Routes (prefixed /api-profiles, all JWT auth):
  GET    ""              list the caller's profiles (no secrets)
  POST   ""              save a profile
  PUT    /{profile_id}   rename / change URL / replace credentials
  DELETE /{profile_id}   delete
"""

from __future__ import annotations

import secrets as _secrets
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, String, Text, text
from sqlalchemy.orm import Session

from backend import Base, engine, get_db, verify_token  # noqa: E402
import target_auth

MAX_PROFILES_PER_USER = 100


class ApiProfileDB(Base):
    __tablename__ = "api_profiles"

    profile_id = Column(String, primary_key=True)
    user_id    = Column(String, nullable=False, index=True)      # ref: users.user_id
    name       = Column(String, nullable=False)
    base_url   = Column(String, nullable=False, default="")
    auth_type  = Column(String, nullable=False, default="none")
    # Shown in lists so a profile is recognisable; neither is a secret.
    key_name   = Column(String, nullable=True)                   # header name, api_key auth
    username   = Column(String, nullable=True)                   # basic auth
    auth_enc   = Column(Text, nullable=False)                    # Fernet(canonical auth json)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow)


Base.metadata.create_all(bind=engine)


def _user_id(username: str, db: Session) -> str:
    row = db.execute(text("SELECT user_id FROM users WHERE username = :u"), {"u": username}).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    return row[0]


class ProfileIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    base_url: str = Field("", max_length=2000)
    auth_config: Dict[str, Any] = {}


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    base_url: Optional[str] = Field(None, max_length=2000)
    auth_config: Optional[Dict[str, Any]] = None      # omitted → credentials unchanged


def _out(p: ApiProfileDB) -> Dict[str, Any]:
    return {
        "profile_id": p.profile_id, "name": p.name, "base_url": p.base_url or "",
        "auth_type": p.auth_type, "key_name": p.key_name, "username": p.username,
        "updated_at": (p.updated_at or p.created_at or datetime.utcnow()).isoformat() + "Z",
    }


def _apply_auth(p: ApiProfileDB, auth_config: Dict[str, Any]) -> None:
    opened = target_auth.open_auth(auth_config)
    if target_auth.auth_type(opened) not in target_auth.AUTH_TYPES + ("profile",):
        raise HTTPException(status_code=400, detail="Unknown authentication type.")
    c = target_auth.normalize_auth(opened)
    if c["type"] == "profile":
        raise HTTPException(status_code=400, detail="A saved API cannot point at another saved API.")
    if c["type"] not in target_auth.AUTH_TYPES:
        raise HTTPException(status_code=400, detail="Unknown authentication type.")
    p.auth_type = c["type"]
    p.key_name = c.get("key_name") if c["type"] == "api_key" else None
    p.username = c.get("username") if c["type"] == "basic" else None
    # Always encrypted, even for "none", so the column has one form.
    p.auth_enc = target_auth.encrypt_json(c)


profiles_router = APIRouter()


@profiles_router.get("")
def list_profiles(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    uid = _user_id(username, db)
    rows = db.query(ApiProfileDB).filter(ApiProfileDB.user_id == uid) \
             .order_by(ApiProfileDB.updated_at.desc()).all()
    return {"profiles": [_out(p) for p in rows]}


@profiles_router.post("")
def create_profile(payload: ProfileIn, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    uid = _user_id(username, db)
    if db.query(ApiProfileDB).filter(ApiProfileDB.user_id == uid).count() >= MAX_PROFILES_PER_USER:
        raise HTTPException(status_code=400, detail="You have reached the limit of saved APIs. Delete one first.")
    p = ApiProfileDB(profile_id="ap_" + _secrets.token_hex(8), user_id=uid,
                     name=payload.name.strip(), base_url=payload.base_url.strip())
    _apply_auth(p, payload.auth_config)
    db.add(p)
    db.commit()
    db.refresh(p)
    return _out(p)


def _owned(profile_id: str, username: str, db: Session) -> ApiProfileDB:
    p = db.query(ApiProfileDB).filter(ApiProfileDB.profile_id == profile_id,
                                      ApiProfileDB.user_id == _user_id(username, db)).first()
    if not p:
        raise HTTPException(status_code=404, detail="Saved API not found")
    return p


@profiles_router.put("/{profile_id}")
def update_profile(profile_id: str, payload: ProfileUpdate,
                   username: str = Depends(verify_token), db: Session = Depends(get_db)):
    p = _owned(profile_id, username, db)
    if payload.name is not None:
        p.name = payload.name.strip()
    if payload.base_url is not None:
        p.base_url = payload.base_url.strip()
    if payload.auth_config is not None:
        _apply_auth(p, payload.auth_config)
    p.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(p)
    return _out(p)


@profiles_router.delete("/{profile_id}")
def delete_profile(profile_id: str, username: str = Depends(verify_token), db: Session = Depends(get_db)):
    p = _owned(profile_id, username, db)
    db.delete(p)
    db.commit()
    return {"deleted": True}
