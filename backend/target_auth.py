"""
Target-API credentials — the one place that knows about them.
────────────────────────────────────────────────────────────────────────────
Every testing module needs the same three things from the API under test: its
base URL, how to authenticate, and the secret itself. Each module used to build
its own headers from its own slightly different dict (key_name vs header_name vs
header, api_key vs key), and saved configs kept the secret in plain text.

This module is the single implementation they all call:

  normalize_auth(cfg)        any module's dict  → one canonical dict (with the
                             old aliases filled in, so legacy readers still work)
  auth_headers(cfg)          canonical dict     → HTTP headers
  seal_auth(cfg)             → the form stored in the database (Fernet-encrypted)
  open_auth(stored)          ← reads both sealed and legacy plain-text rows
  resolve_auth(cfg, db, …)   opens it and, when it is a reference to a saved API
                             profile ({type: "profile", profile_id}), loads that
                             profile's credentials for the calling user
  assert_public_url(url)     refuses URLs that are not public http(s) hosts, so a
                             logged-in user cannot point the server at itself,
                             the private network or a cloud metadata address

It deliberately imports nothing from backend.py, so backend.py can import it at
the top and use it in any handler. backend.py calls configure(SECRET_KEY) once.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import ipaddress
import json
import os
import socket
from typing import Any, Dict, Optional
from urllib.parse import urlparse

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from sqlalchemy import text

_SECRET_KEY: Optional[str] = None
_LOCAL_MODE = os.getenv("FLASQO_LOCAL", "0") == "1"

AUTH_TYPES = ("none", "bearer", "api_key", "basic")
_TYPE_ALIASES = {"apikey": "api_key", "api-key": "api_key", "token": "bearer", "": "none"}
# Any of these present (and non-empty) means the dict carries a secret.
_SECRET_KEYS = ("token", "api_key", "key", "password")


def configure(secret_key: str) -> None:
    """Called once by backend.py with the app's SECRET_KEY."""
    global _SECRET_KEY
    _SECRET_KEY = secret_key


_session_factory = None


def set_session_factory(factory) -> None:
    """Called once by backend.py with SessionLocal, for resolve_auth_for()."""
    global _session_factory
    _session_factory = factory


def _fernet() -> Fernet:
    if not _SECRET_KEY:
        raise RuntimeError("target_auth.configure(SECRET_KEY) has not been called")
    key = base64.urlsafe_b64encode(
        hashlib.sha256(("flasqo-target-auth:v1:" + _SECRET_KEY).encode()).digest()
    )
    return Fernet(key)


def encrypt_json(value: Dict[str, Any]) -> str:
    """Ciphertext for a dict; read back with open_auth({"_sealed": ciphertext})."""
    return _fernet().encrypt(json.dumps(value).encode()).decode()


# A single secret string kept in an ordinary text column (the user's GitHub
# token). The prefix tells a sealed value from one written before sealing existed.
_SEALED_TEXT_PREFIX = "enc:v1:"


def is_sealed_text(stored: Optional[str]) -> bool:
    return bool(stored) and stored.startswith(_SEALED_TEXT_PREFIX)


def seal_text(value: Optional[str]) -> Optional[str]:
    """Ciphertext for a secret string; empty stays empty, sealed stays as it is."""
    if not value or is_sealed_text(value):
        return value or None
    return _SEALED_TEXT_PREFIX + _fernet().encrypt(value.encode()).decode()


def open_text(stored: Optional[str]) -> Optional[str]:
    """The secret back. A value from before sealing is returned unchanged; one
    that cannot be decrypted (the SECRET_KEY changed) gives None."""
    if not stored:
        return None
    if not is_sealed_text(stored):
        return stored
    try:
        return _fernet().decrypt(stored[len(_SEALED_TEXT_PREFIX):].encode()).decode()
    except Exception:
        return None


# ── One shape ──────────────────────────────────────────────────────────────────

def auth_type(cfg: Optional[Dict[str, Any]]) -> str:
    raw = str((cfg or {}).get("type") or "none").strip().lower()
    return _TYPE_ALIASES.get(raw, raw)


def normalize_auth(cfg: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Return the canonical auth dict for any of the shapes the modules send.

    The result also carries the legacy alias keys (header_name / header / key),
    so code that still reads an old key name keeps working unchanged.
    """
    cfg = cfg if isinstance(cfg, dict) else {}
    t = auth_type(cfg)
    if t == "bearer":
        token = str(cfg.get("token") or "").strip()
        if token.lower().startswith("bearer "):          # pasted with the prefix
            token = token[7:].strip()
        return {"type": "bearer", "token": token}
    if t == "api_key":
        name = (cfg.get("key_name") or cfg.get("header_name") or cfg.get("header")
                or cfg.get("api_key_header") or "X-API-Key")
        value = cfg.get("api_key") or cfg.get("key") or ""
        return {"type": "api_key", "api_key": value, "key_name": name,
                "header_name": name, "header": name, "key": value}
    if t == "basic":
        return {"type": "basic", "username": cfg.get("username") or "",
                "password": cfg.get("password") or ""}
    if t == "profile":
        return {"type": "profile", "profile_id": str(cfg.get("profile_id") or ""),
                "profile_name": cfg.get("profile_name") or "",
                "auth_type": cfg.get("auth_type") or ""}
    return {"type": "none"}


def auth_headers(cfg: Optional[Dict[str, Any]]) -> Dict[str, str]:
    """HTTP headers for a (resolved) auth dict. Empty credentials add nothing."""
    c = normalize_auth(cfg)
    if c["type"] == "bearer" and c["token"]:
        return {"Authorization": f"Bearer {c['token']}"}
    if c["type"] == "api_key" and c["api_key"]:
        return {str(c["key_name"]): str(c["api_key"])}
    if c["type"] == "basic" and c["username"]:
        raw = f"{c['username']}:{c['password']}".encode()
        return {"Authorization": "Basic " + base64.b64encode(raw).decode()}
    return {}


def has_secret(cfg: Optional[Dict[str, Any]]) -> bool:
    return isinstance(cfg, dict) and any(cfg.get(k) for k in _SECRET_KEYS)


# ── At rest ────────────────────────────────────────────────────────────────────

def public_auth(cfg: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """What someone other than the owner may see of a credential: its kind, never its value."""
    c = normalize_auth(cfg)
    out: Dict[str, Any] = {"type": c["type"], "hidden": c["type"] != "none"}
    if c["type"] == "api_key":
        out["key_name"] = c["key_name"]
    return out


def seal_auth(cfg: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """The form an auth dict takes in the database.

    Dicts with a secret become {"type": <type>, "_sealed": <ciphertext>}; the
    type stays readable so lists can show it. Dicts with no secret (none, or a
    reference to a saved profile) are stored as they are.
    """
    if not isinstance(cfg, dict):
        return {"type": "none"}
    if "_sealed" in cfg or not has_secret(cfg):
        return cfg
    return {"type": auth_type(cfg), "_sealed": encrypt_json(cfg)}


def open_auth(stored: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Inverse of seal_auth; also accepts rows written before sealing existed."""
    if not isinstance(stored, dict):
        return {}
    if "_sealed" not in stored:
        return stored
    try:
        return json.loads(_fernet().decrypt(str(stored["_sealed"]).encode()).decode())
    except (InvalidToken, ValueError):
        # SECRET_KEY changed since this was saved: the credential is gone.
        return {"type": "none", "unreadable": True}


def seal_services(services: Any) -> Any:
    """Seal the auth_config of each service in an integration scenario."""
    if not isinstance(services, list):
        return services
    return [{**s, "auth_config": seal_auth(s.get("auth_config") or {})} if isinstance(s, dict) else s
            for s in services]


def open_services(services: Any) -> Any:
    if not isinstance(services, list):
        return services
    return [{**s, "auth_config": open_auth(s.get("auth_config") or {})} if isinstance(s, dict) else s
            for s in services]


# ── Saved profiles ─────────────────────────────────────────────────────────────

def resolve_auth(cfg: Optional[Dict[str, Any]], db, *, username: Optional[str] = None,
                 user_id: Optional[str] = None) -> Dict[str, Any]:
    """Turn whatever a client or a stored row holds into usable credentials.

    A reference to a saved API profile is looked up for the given user only —
    another user's profile id resolves to nothing, exactly like a missing one.
    """
    c = open_auth(cfg) if isinstance(cfg, dict) else {}
    if auth_type(c) != "profile":
        return normalize_auth(c)
    profile_id = str(c.get("profile_id") or "")
    if user_id is not None:
        row = db.execute(
            text("SELECT auth_enc FROM api_profiles WHERE profile_id = :p AND user_id = :u"),
            {"p": profile_id, "u": user_id}).fetchone()
    else:
        row = db.execute(
            text("SELECT p.auth_enc FROM api_profiles p JOIN users u ON u.user_id = p.user_id "
                 "WHERE p.profile_id = :p AND u.username = :n"),
            {"p": profile_id, "n": username or ""}).fetchone()
    if not row:
        raise HTTPException(
            status_code=400,
            detail="The saved API this uses no longer exists. Pick another saved API or enter the credentials again.")
    return normalize_auth(open_auth({"_sealed": row[0]}))


def resolve_auth_for(cfg: Optional[Dict[str, Any]], username: Optional[str]) -> Dict[str, Any]:
    """resolve_auth for the isolated modules, which have a username (left on
    request.state by the login gate) but no database session of their own."""
    if auth_type(cfg) != "profile":
        return normalize_auth(open_auth(cfg) if isinstance(cfg, dict) else {})
    if _session_factory is None:
        raise HTTPException(status_code=503, detail="Saved APIs are unavailable.")
    db = _session_factory()
    try:
        return resolve_auth(cfg, db, username=username)
    finally:
        db.close()


# ── Where the server may send requests ─────────────────────────────────────────

_PRIVATE_MESSAGE = ("Only public addresses can be tested from the cloud app. "
                    "Use the Flasqo desktop app for local or private APIs.")


def assert_public_url(url: str) -> None:
    """400 unless url is http(s) and every address it resolves to is public."""
    parsed = urlparse((url or "").strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Enter a full http(s) URL.")
    if _LOCAL_MODE:
        return
    try:
        infos = socket.getaddrinfo(
            parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80),
            type=socket.SOCK_STREAM)
    except Exception:
        raise HTTPException(status_code=400, detail=f"The address '{parsed.hostname}' could not be found.")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        if (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
                or ip.is_multicast or ip.is_unspecified):
            raise HTTPException(status_code=400, detail=_PRIVATE_MESSAGE)


async def guard_url(url: str) -> None:
    """assert_public_url without blocking the event loop on DNS."""
    await asyncio.to_thread(assert_public_url, url)
