"""
Flasqo Shield — encrypted credential vault (M3c)
────────────────────────────────────────────────────────────────────────────
Save a BOLA scan configuration — target + test identities — so it can be re-run
later without re-entering credentials. This is Shield's first stateful feature.

Follows ci_trigger.py: reuses backend.py's shared Base / engine / get_db /
verify_token / SECRET_KEY / JSONB rather than standing up its own DB connection.

Identity secrets are encrypted at rest with Fernet (AES-128-CBC + HMAC) using a
key derived from SECRET_KEY. They are stored only as ciphertext, decrypted solely
server-side to run a scan, and NEVER returned to the client (list/save responses
expose identity labels only).

Routes (prefixed /shield/vault):
  POST   /shield/vault              Save a scan config          [JWT auth]
  GET    /shield/vault              List saved configs          [JWT auth]
  DELETE /shield/vault/{entry_id}   Delete a saved config       [JWT auth]
  POST   /shield/vault/{entry_id}/scan   Re-run a saved BOLA scan [JWT auth]
"""

from __future__ import annotations

import base64
import hashlib
import secrets as _secrets
from datetime import datetime
from typing import Any, Dict, List, Optional

from cryptography.fernet import Fernet, InvalidToken
from fastapi.encoders import jsonable_encoder
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, String, text
from sqlalchemy.orm import Session

# Shared infrastructure — imported, never redeclared (resolves because backend.py
# imports this module near the bottom, after these names are bound).
from backend import Base, engine, get_db, verify_token, JSONB, SECRET_KEY  # noqa: E402


# ── Encryption ─────────────────────────────────────────────────────────────────

def _fernet() -> Fernet:
    key = base64.urlsafe_b64encode(
        hashlib.sha256(("flasqo-shield-vault:v1:" + SECRET_KEY).encode()).digest()
    )
    return Fernet(key)


def encrypt_secret(plaintext: str) -> str:
    return _fernet().encrypt((plaintext or "").encode()).decode()


def decrypt_secret(token: str) -> str:
    return _fernet().decrypt((token or "").encode()).decode()


# ── Model ──────────────────────────────────────────────────────────────────────

class ShieldVaultEntryDB(Base):
    __tablename__ = "shield_vault_entries"

    entry_id   = Column(String, primary_key=True)
    user_id    = Column(String, nullable=False, index=True)       # ref: users.user_id
    name       = Column(String, nullable=False)
    target     = Column(String, nullable=False)
    # identities: list of {label, auth_type, header_name, username, secret_enc}
    identities = Column(JSONB, nullable=False)
    settings   = Column(JSONB, nullable=True)                     # {enumerate_ids, max_ids, ...}
    created_at = Column(DateTime, default=datetime.utcnow)


# backend.py's own create_all already ran before this import; this creates the
# vault table too. Safe to call twice — only missing tables are created.
Base.metadata.create_all(bind=engine)


def _get_user_id(username: str, db: Session) -> str:
    row = db.execute(
        text("SELECT user_id FROM users WHERE username = :u"), {"u": username}
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="User not found")
    return row[0]


# ── Schemas ────────────────────────────────────────────────────────────────────

class VaultIdentityIn(BaseModel):
    label: str = Field(..., max_length=80)
    auth_type: str = "bearer"
    secret: str
    header_name: str = "Authorization"
    username: Optional[str] = None


class VaultSaveRequest(BaseModel):
    name: str = Field(..., max_length=120)
    target: str
    identities: List[VaultIdentityIn]
    settings: Optional[Dict[str, Any]] = None


class VaultEntryOut(BaseModel):
    entry_id: str
    name: str
    target: str
    identity_labels: List[str]   # labels only — secrets are NEVER returned
    created_at: str


def _to_out(e: ShieldVaultEntryDB) -> VaultEntryOut:
    labels = [i.get("label", "") for i in (e.identities or [])]
    return VaultEntryOut(
        entry_id=e.entry_id, name=e.name, target=e.target,
        identity_labels=labels,
        created_at=e.created_at.isoformat() if e.created_at else "",
    )


# ── Router ─────────────────────────────────────────────────────────────────────

vault_router = APIRouter()


@vault_router.post("", response_model=VaultEntryOut)
def save_entry(payload: VaultSaveRequest, username: str = Depends(verify_token),
               db: Session = Depends(get_db)):
    if not payload.identities:
        raise HTTPException(status_code=400, detail="At least one identity is required.")
    user_id = _get_user_id(username, db)
    enc = [{
        "label": i.label, "auth_type": i.auth_type, "header_name": i.header_name,
        "username": i.username, "secret_enc": encrypt_secret(i.secret),
    } for i in payload.identities]
    entry = ShieldVaultEntryDB(
        entry_id="sv_" + _secrets.token_hex(8), user_id=user_id,
        name=payload.name, target=payload.target, identities=enc,
        settings=payload.settings or {},
    )
    db.add(entry)
    db.commit()
    return _to_out(entry)


@vault_router.get("", response_model=List[VaultEntryOut])
def list_entries(username: str = Depends(verify_token), db: Session = Depends(get_db)):
    user_id = _get_user_id(username, db)
    rows = (db.query(ShieldVaultEntryDB)
            .filter(ShieldVaultEntryDB.user_id == user_id)
            .order_by(ShieldVaultEntryDB.created_at.desc()).all())
    return [_to_out(r) for r in rows]


@vault_router.delete("/{entry_id}")
def delete_entry(entry_id: str, username: str = Depends(verify_token),
                 db: Session = Depends(get_db)):
    user_id = _get_user_id(username, db)
    e = (db.query(ShieldVaultEntryDB)
         .filter(ShieldVaultEntryDB.entry_id == entry_id,
                 ShieldVaultEntryDB.user_id == user_id).first())
    if not e:
        raise HTTPException(status_code=404, detail="Entry not found")
    db.delete(e)
    db.commit()
    return {"deleted": True}


@vault_router.post("/{entry_id}/scan")
async def rerun_scan(entry_id: str, username: str = Depends(verify_token),
                     db: Session = Depends(get_db)):
    """Decrypt a saved config and re-run its BOLA scan, through the same gates."""
    user_id = _get_user_id(username, db)
    e = (db.query(ShieldVaultEntryDB)
         .filter(ShieldVaultEntryDB.entry_id == entry_id,
                 ShieldVaultEntryDB.user_id == user_id).first())
    if not e:
        raise HTTPException(status_code=404, detail="Entry not found")

    # Reuse the live gates (SSRF + ownership) and the engine. Imported lazily to
    # avoid an import cycle (shield -> backend -> shield_vault).
    from shield import validate_target_host, TargetRejected, verify_ownership
    from shield_bola import Identity, run_bola_scan

    try:
        origin, host = validate_target_host(e.target)
    except TargetRejected as ex:
        raise HTTPException(status_code=400, detail=str(ex))

    verified, _method = await verify_ownership(username, origin, host)
    if not verified:
        raise HTTPException(status_code=403, detail="Target ownership is not verified.")

    try:
        identities = [Identity(
            label=i["label"], auth_type=i.get("auth_type", "bearer"),
            secret=decrypt_secret(i["secret_enc"]),
            header_name=i.get("header_name", "Authorization"),
            username=i.get("username"),
        ) for i in e.identities]
    except InvalidToken:
        raise HTTPException(status_code=500, detail="Stored credentials could not be decrypted.")

    s = e.settings or {}
    try:
        result = await run_bola_scan(
            origin, identities,
            max_resources=int(s.get("max_resources", 25)),
            max_ids=int(s.get("max_ids", 10)),
            enumerate_ids=bool(s.get("enumerate_ids", True)),
        )
    except Exception:
        raise HTTPException(status_code=502, detail="The scan could not be completed.")

    # Record it like a scan started from the BOLA page, so it shows in the full
    # report and in Test History. Bookkeeping never fails the scan.
    data = jsonable_encoder(result)
    try:
        from shield_report import record_scan_run
        run_id = record_scan_run(username, "bola", e.target, None, data)
        if run_id:
            data["run_id"] = run_id
    except Exception as exc:
        print(f"[shield-vault] could not record scan run: {type(exc).__name__}")
    return data
