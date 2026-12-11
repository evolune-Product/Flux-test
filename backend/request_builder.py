# -*- coding: utf-8 -*-
"""
Request Builder — the manual API client (Postman-style core).

Every collection, saved request, environment and history entry belongs to
one user, and nothing is readable or changeable by anyone else. Request
definitions, environment variables and history carry credentials, so they are
encrypted at rest (target_auth.seal_text). The send engine only calls public
addresses (every redirect hop is checked) unless the app runs in desktop mode.

Follows api_profiles.py: reuses backend.py's Base / engine / get_db and is
included near the bottom of backend.py behind require_login.

Provides:
  POST   /rb/send                        proxy-send any HTTP request, returns full response + timing
  GET    /rb/collections                 list collections with their requests
  POST   /rb/collections                 create collection
  PUT    /rb/collections/{cid}           rename collection
  DELETE /rb/collections/{cid}           delete collection (and its requests)
  POST   /rb/collections/{cid}/requests  save request into collection
  PUT    /rb/requests/{rid}              update saved request
  DELETE /rb/requests/{rid}              delete saved request
  GET    /rb/environments                list environments
  POST   /rb/environments                create environment
  PUT    /rb/environments/{eid}          update environment (name/vars/active)
  DELETE /rb/environments/{eid}          delete environment
  GET    /rb/history                     recent request history
  DELETE /rb/history                     clear history
  POST   /rb/import/postman              import a Postman Collection v2.x JSON
  POST   /rb/import/curl                 parse a cURL command into a request definition
  GET    /rb/collections/{cid}/export    export as Postman Collection v2.1 JSON
  POST   /rb/suggest-checks              draft checks for a request from the response it just got
"""

import base64
import json
import logging
import math
import os
import re
import shlex
import sqlite3
import time
import uuid
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import Boolean, Column, Float, Integer, String, Text
from sqlalchemy.orm import Session

from backend import Base, engine, get_db, limiter, FLASQO_LOCAL, LOCAL_USERNAME  # noqa: E402
import ai
import target_auth

logger = logging.getLogger(__name__)

request_builder_router = APIRouter()

# ──────────────────────────────────────────────────────────
# Storage
# ──────────────────────────────────────────────────────────

MAX_COLLECTIONS = 100          # per user
MAX_REQUESTS = 2000            # per user, across collections
MAX_ENVIRONMENTS = 50          # per user
MAX_HISTORY = 200              # per user; older entries are dropped
MAX_DEFINITION_BYTES = 512_000
MAX_RESPONSE_BYTES = 5_000_000
MAX_REDIRECTS = 10
MAX_TIMEOUT_SECONDS = 60.0


class RbCollection(Base):
    __tablename__ = "rb_collections"
    id = Column(String, primary_key=True)
    owner = Column(String, nullable=False, index=True)          # users.username
    name = Column(String, nullable=False)
    created_at = Column(Float, nullable=False)


class RbRequest(Base):
    __tablename__ = "rb_requests"
    id = Column(String, primary_key=True)
    owner = Column(String, nullable=False, index=True)
    collection_id = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    sort = Column(Integer, nullable=False, default=0)
    definition_enc = Column(Text, nullable=False)               # sealed RequestDefinition json
    created_at = Column(Float, nullable=False)
    updated_at = Column(Float, nullable=False)


class RbEnvironment(Base):
    __tablename__ = "rb_environments"
    id = Column(String, primary_key=True)
    owner = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    variables_enc = Column(Text, nullable=False)                # sealed [KV] json
    is_active = Column(Boolean, nullable=False, default=False)
    created_at = Column(Float, nullable=False)


class RbHistory(Base):
    __tablename__ = "rb_history"
    id = Column(String, primary_key=True)
    owner = Column(String, nullable=False, index=True)
    method = Column(String, nullable=False)
    url_enc = Column(Text, nullable=False)                      # sealed: a URL can carry a key
    status = Column(Integer, nullable=True)
    time_ms = Column(Float, nullable=True)
    size_bytes = Column(Integer, nullable=True)
    definition_enc = Column(Text, nullable=False)
    created_at = Column(Float, nullable=False, index=True)


Base.metadata.create_all(bind=engine)


def _owner(request: Request) -> str:
    """The signed-in user; set by backend.require_login for every /rb route."""
    return request.state.username


def _seal(value: Any) -> str:
    return target_auth.seal_text(json.dumps(value))


def _open(stored: str, default: Any) -> Any:
    try:
        return json.loads(target_auth.open_text(stored))
    except Exception:
        return default


def _clean_name(name: Optional[str], fallback: str) -> str:
    return ((name or "").strip() or fallback)[:200]


def _seal_definition(definition: "RequestDefinition") -> str:
    raw = definition.model_dump_json()
    if len(raw.encode()) > MAX_DEFINITION_BYTES:
        raise HTTPException(status_code=413, detail="This request is too large to save.")
    return target_auth.seal_text(raw)


def _import_desktop_store() -> None:
    """Desktop mode only, once: bring the old single-user sqlite store into the database."""
    old_path = os.path.join(os.getenv("FLASQO_DATA_DIR", os.path.expanduser("~/.flasqo")), "request_builder.db")
    if not FLASQO_LOCAL or not os.path.exists(old_path):
        return
    from backend import SessionLocal
    db = SessionLocal()
    try:
        if db.query(RbCollection).filter(RbCollection.owner == LOCAL_USERNAME).first() \
                or db.query(RbEnvironment).filter(RbEnvironment.owner == LOCAL_USERNAME).first():
            return
        old = sqlite3.connect(old_path)
        old.row_factory = sqlite3.Row
        try:
            for c in old.execute("SELECT * FROM collections"):
                db.add(RbCollection(id=c["id"], owner=LOCAL_USERNAME, name=c["name"], created_at=c["created_at"]))
            for r in old.execute("SELECT * FROM requests"):
                db.add(RbRequest(id=r["id"], owner=LOCAL_USERNAME, collection_id=r["collection_id"], name=r["name"],
                                 sort=r["sort"], definition_enc=target_auth.seal_text(r["definition"]),
                                 created_at=r["created_at"], updated_at=r["updated_at"]))
            for e in old.execute("SELECT * FROM environments"):
                db.add(RbEnvironment(id=e["id"], owner=LOCAL_USERNAME, name=e["name"],
                                     variables_enc=target_auth.seal_text(e["variables"]),
                                     is_active=bool(e["is_active"]), created_at=time.time()))
            db.commit()
        finally:
            old.close()
    except Exception:
        db.rollback()      # the old file stays as it is; nothing is lost
    finally:
        db.close()


_import_desktop_store()

# ──────────────────────────────────────────────────────────
# Models
# ──────────────────────────────────────────────────────────


class KV(BaseModel):
    key: str = ""
    value: str = ""
    enabled: bool = True


class AuthConfig(BaseModel):
    type: str = "none"  # none | bearer | basic | apikey
    token: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    key: Optional[str] = None
    value: Optional[str] = None
    add_to: str = "header"  # header | query


class BodyConfig(BaseModel):
    mode: str = "none"  # none | json | raw | urlencoded | formdata | graphql
    raw: Optional[str] = None
    content_type: Optional[str] = None
    urlencoded: List[KV] = []
    formdata: List[KV] = []
    graphql_query: Optional[str] = None
    graphql_variables: Optional[str] = None


class Assertion(BaseModel):
    """Client-evaluated test assertion attached to a request (Postman-style 'Tests')."""
    type: str = "status_equals"  # status_equals | body_contains | json_path_equals | time_below_ms | header_exists
    target: str = ""             # json path / header name (when applicable)
    value: str = ""              # expected value
    enabled: bool = True


class RequestDefinition(BaseModel):
    method: str = "GET"
    url: str
    params: List[KV] = []
    headers: List[KV] = []
    auth: AuthConfig = AuthConfig()
    body: BodyConfig = BodyConfig()
    tests: List[Assertion] = []
    timeout: float = 30.0
    follow_redirects: bool = True
    verify_ssl: bool = True


class SendRequest(BaseModel):
    request: RequestDefinition
    save_history: bool = True


class SaveRequestBody(BaseModel):
    name: str
    definition: RequestDefinition
    sort: Optional[int] = None


class CollectionBody(BaseModel):
    name: str


class EnvironmentBody(BaseModel):
    name: Optional[str] = None
    variables: Optional[List[KV]] = None
    is_active: Optional[bool] = None


class PostmanImportBody(BaseModel):
    collection_json: str


class CurlImportBody(BaseModel):
    curl: str


# ──────────────────────────────────────────────────────────
# Send engine
# ──────────────────────────────────────────────────────────


def _build_httpx_kwargs(d: RequestDefinition) -> Dict[str, Any]:
    headers: Dict[str, str] = {}
    for h in d.headers:
        if h.enabled and h.key:
            headers[h.key] = h.value

    params: List[tuple] = [(p.key, p.value) for p in d.params if p.enabled and p.key]

    # Auth
    if d.auth.type == "bearer" and d.auth.token:
        headers.setdefault("Authorization", f"Bearer {d.auth.token}")
    elif d.auth.type == "basic" and d.auth.username is not None:
        cred = base64.b64encode(f"{d.auth.username}:{d.auth.password or ''}".encode()).decode()
        headers.setdefault("Authorization", f"Basic {cred}")
    elif d.auth.type == "apikey" and d.auth.key:
        if d.auth.add_to == "query":
            params.append((d.auth.key, d.auth.value or ""))
        else:
            headers.setdefault(d.auth.key, d.auth.value or "")

    kwargs: Dict[str, Any] = {"headers": headers, "params": params or None}

    # Body
    b = d.body
    if b.mode == "json" and b.raw is not None:
        headers.setdefault("Content-Type", "application/json")
        kwargs["content"] = b.raw.encode()
    elif b.mode == "raw" and b.raw is not None:
        if b.content_type:
            headers.setdefault("Content-Type", b.content_type)
        kwargs["content"] = b.raw.encode()
    elif b.mode == "urlencoded":
        kwargs["data"] = {kv.key: kv.value for kv in b.urlencoded if kv.enabled and kv.key}
    elif b.mode == "formdata":
        # (None, value) parts make httpx send multipart/form-data with plain text fields.
        fields = [(kv.key, (None, kv.value or "")) for kv in b.formdata if kv.enabled and kv.key]
        if fields:
            kwargs["files"] = fields
    elif b.mode == "graphql":
        headers.setdefault("Content-Type", "application/json")
        variables = {}
        if b.graphql_variables:
            try:
                variables = json.loads(b.graphql_variables)
            except json.JSONDecodeError:
                variables = {}
        kwargs["content"] = json.dumps({"query": b.graphql_query or "", "variables": variables}).encode()

    return kwargs


async def _send_once(client: httpx.AsyncClient, method: str, url: str, kwargs: Dict[str, Any]):
    """One hop. Returns (response, body bytes, truncated?) with the body capped."""
    async with client.stream(method, url, **kwargs) as resp:
        chunks, size, truncated = [], 0, False
        async for chunk in resp.aiter_bytes():
            size += len(chunk)
            if size > MAX_RESPONSE_BYTES:
                chunks.append(chunk[: len(chunk) - (size - MAX_RESPONSE_BYTES)])
                truncated = True
                break
            chunks.append(chunk)
        return resp, b"".join(chunks), truncated


@request_builder_router.post("/send")
@limiter.limit("120/minute")
async def send_request(request: Request, body: SendRequest, db: Session = Depends(get_db)):
    owner = _owner(request)
    d = body.request
    kwargs = _build_httpx_kwargs(d)
    method = d.method.upper()
    url = d.url
    started = time.perf_counter()
    result: Dict[str, Any] = {}

    try:
        # The server sends this request, so it may only reach public addresses
        # (desktop mode allows local ones). Redirects are followed by hand so
        # that every hop is checked, not just the first.
        await target_auth.guard_url(url)
        async with httpx.AsyncClient(
            timeout=min(max(d.timeout, 1.0), MAX_TIMEOUT_SECONDS), follow_redirects=False, verify=d.verify_ssl
        ) as client:
            hops = 0
            while True:
                resp, raw, truncated = await _send_once(client, method, url, kwargs)
                if not (d.follow_redirects and resp.is_redirect and resp.headers.get("location")):
                    break
                hops += 1
                if hops > MAX_REDIRECTS:
                    raise HTTPException(status_code=400, detail="Too many redirects.")
                next_url = urljoin(str(resp.url), resp.headers["location"])
                await target_auth.guard_url(next_url)
                headers = dict(kwargs.get("headers") or {})
                if urlparse(next_url).netloc != urlparse(str(resp.url)).netloc:
                    # Credentials are for the host they were typed for.
                    for name in list(headers):
                        if name.lower() in ("authorization", "cookie", "proxy-authorization"):
                            headers.pop(name)
                if resp.status_code == 303 or (resp.status_code in (301, 302) and method not in ("GET", "HEAD")):
                    method = "GET"
                    for name in list(headers):
                        if name.lower() in ("content-type", "content-length"):
                            headers.pop(name)
                    kwargs = {"headers": headers}
                else:
                    kwargs = {**kwargs, "headers": headers, "params": None}
                url = next_url
        elapsed_ms = (time.perf_counter() - started) * 1000

        is_text = True
        try:
            text = raw.decode(resp.encoding or "utf-8")
        except (UnicodeDecodeError, LookupError):
            is_text = False
            text = None

        result = {
            "ok": True,
            "status": resp.status_code,
            "status_text": resp.reason_phrase,
            "http_version": resp.http_version,
            "headers": [{"key": k, "value": v} for k, v in resp.headers.items()],
            "cookies": [{"key": k, "value": v} for k, v in resp.cookies.items()],
            "is_text": is_text,
            "body": text,
            "body_base64": base64.b64encode(raw).decode() if not is_text else None,
            "size_bytes": len(raw),
            "truncated": truncated,
            "time_ms": round(elapsed_ms, 2),
            "final_url": str(resp.url),
        }
    except HTTPException as e:
        elapsed_ms = (time.perf_counter() - started) * 1000
        result = {"ok": False, "error": str(e.detail), "time_ms": round(elapsed_ms, 2)}
    except Exception as e:
        elapsed_ms = (time.perf_counter() - started) * 1000
        result = {"ok": False, "error": f"{type(e).__name__}: {e}", "time_ms": round(elapsed_ms, 2)}

    if body.save_history:
        try:
            db.add(RbHistory(
                id=uuid.uuid4().hex, owner=owner, method=d.method.upper(), url_enc=_seal(d.url),
                status=result.get("status"), time_ms=result.get("time_ms"), size_bytes=result.get("size_bytes"),
                definition_enc=_seal_definition(d), created_at=time.time(),
            ))
            db.flush()
            # Keep each user's history bounded.
            stale = (db.query(RbHistory.id).filter(RbHistory.owner == owner)
                     .order_by(RbHistory.created_at.desc()).offset(MAX_HISTORY).all())
            if stale:
                db.query(RbHistory).filter(RbHistory.id.in_([row[0] for row in stale])).delete(synchronize_session=False)
            db.commit()
        except Exception:
            db.rollback()      # a history write must never fail the send

    return result


# ──────────────────────────────────────────────────────────
# Collections & requests
# ──────────────────────────────────────────────────────────


def _collection(db: Session, owner: str, cid: str) -> RbCollection:
    col = db.query(RbCollection).filter(RbCollection.id == cid, RbCollection.owner == owner).first()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    return col


def _create_collection(db: Session, owner: str, name: str) -> RbCollection:
    if db.query(RbCollection).filter(RbCollection.owner == owner).count() >= MAX_COLLECTIONS:
        raise HTTPException(status_code=400, detail=f"You can keep up to {MAX_COLLECTIONS} collections.")
    col = RbCollection(id=uuid.uuid4().hex, owner=owner, name=_clean_name(name, "New Collection"), created_at=time.time())
    db.add(col)
    return col


def _check_request_room(db: Session, owner: str, adding: int = 1) -> None:
    if db.query(RbRequest).filter(RbRequest.owner == owner).count() + adding > MAX_REQUESTS:
        raise HTTPException(status_code=400, detail=f"You can keep up to {MAX_REQUESTS} saved requests.")


@request_builder_router.get("/collections")
async def list_collections(request: Request, db: Session = Depends(get_db)):
    owner = _owner(request)
    cols = db.query(RbCollection).filter(RbCollection.owner == owner).order_by(RbCollection.created_at).all()
    reqs = (db.query(RbRequest).filter(RbRequest.owner == owner)
            .order_by(RbRequest.sort, RbRequest.created_at).all())
    by_col: Dict[str, List[Dict]] = {}
    for r in reqs:
        by_col.setdefault(r.collection_id, []).append(
            {"id": r.id, "name": r.name, "sort": r.sort, "definition": _open(r.definition_enc, {})}
        )
    return [{"id": c.id, "name": c.name, "requests": by_col.get(c.id, [])} for c in cols]


@request_builder_router.post("/collections")
async def create_collection(request: Request, body: CollectionBody, db: Session = Depends(get_db)):
    col = _create_collection(db, _owner(request), body.name)
    db.commit()
    return {"id": col.id, "name": col.name, "requests": []}


@request_builder_router.put("/collections/{cid}")
async def rename_collection(cid: str, request: Request, body: CollectionBody, db: Session = Depends(get_db)):
    col = _collection(db, _owner(request), cid)
    col.name = _clean_name(body.name, col.name)
    db.commit()
    return {"ok": True}


@request_builder_router.delete("/collections/{cid}")
async def delete_collection(cid: str, request: Request, db: Session = Depends(get_db)):
    owner = _owner(request)
    col = _collection(db, owner, cid)
    db.query(RbRequest).filter(RbRequest.owner == owner, RbRequest.collection_id == cid).delete(synchronize_session=False)
    db.delete(col)
    db.commit()
    return {"ok": True}


@request_builder_router.post("/collections/{cid}/requests")
async def save_request(cid: str, request: Request, body: SaveRequestBody, db: Session = Depends(get_db)):
    owner = _owner(request)
    _collection(db, owner, cid)
    _check_request_room(db, owner)
    sort = body.sort
    if sort is None:
        last = (db.query(RbRequest.sort).filter(RbRequest.owner == owner, RbRequest.collection_id == cid)
                .order_by(RbRequest.sort.desc()).first())
        sort = (last[0] if last else 0) + 1
    now = time.time()
    row = RbRequest(id=uuid.uuid4().hex, owner=owner, collection_id=cid, name=_clean_name(body.name, "Untitled Request"),
                    sort=sort, definition_enc=_seal_definition(body.definition), created_at=now, updated_at=now)
    db.add(row)
    db.commit()
    return {"id": row.id, "name": row.name, "sort": sort, "definition": body.definition.model_dump()}


@request_builder_router.put("/requests/{rid}")
async def update_request(rid: str, request: Request, body: SaveRequestBody, db: Session = Depends(get_db)):
    row = db.query(RbRequest).filter(RbRequest.id == rid, RbRequest.owner == _owner(request)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Request not found")
    row.name = _clean_name(body.name, row.name)
    row.definition_enc = _seal_definition(body.definition)
    row.updated_at = time.time()
    db.commit()
    return {"ok": True}


@request_builder_router.delete("/requests/{rid}")
async def delete_request(rid: str, request: Request, db: Session = Depends(get_db)):
    db.query(RbRequest).filter(RbRequest.id == rid, RbRequest.owner == _owner(request)).delete(synchronize_session=False)
    db.commit()
    return {"ok": True}


# ──────────────────────────────────────────────────────────
# Environments
# ──────────────────────────────────────────────────────────


@request_builder_router.get("/environments")
async def list_environments(request: Request, db: Session = Depends(get_db)):
    rows = (db.query(RbEnvironment).filter(RbEnvironment.owner == _owner(request))
            .order_by(RbEnvironment.created_at).all())
    return [{"id": r.id, "name": r.name, "variables": _open(r.variables_enc, []), "is_active": bool(r.is_active)}
            for r in rows]


@request_builder_router.post("/environments")
async def create_environment(request: Request, body: EnvironmentBody, db: Session = Depends(get_db)):
    owner = _owner(request)
    if db.query(RbEnvironment).filter(RbEnvironment.owner == owner).count() >= MAX_ENVIRONMENTS:
        raise HTTPException(status_code=400, detail=f"You can keep up to {MAX_ENVIRONMENTS} environments.")
    variables = [v.model_dump() for v in (body.variables or [])]
    row = RbEnvironment(id=uuid.uuid4().hex, owner=owner, name=_clean_name(body.name, "New Environment"),
                        variables_enc=_seal(variables), is_active=False, created_at=time.time())
    db.add(row)
    db.commit()
    return {"id": row.id, "name": row.name, "variables": variables, "is_active": False}


@request_builder_router.put("/environments/{eid}")
async def update_environment(eid: str, request: Request, body: EnvironmentBody, db: Session = Depends(get_db)):
    owner = _owner(request)
    row = db.query(RbEnvironment).filter(RbEnvironment.id == eid, RbEnvironment.owner == owner).first()
    if not row:
        raise HTTPException(status_code=404, detail="Environment not found")
    if body.name is not None:
        row.name = _clean_name(body.name, row.name)
    if body.variables is not None:
        variables = [v.model_dump() for v in body.variables]
        if len(json.dumps(variables).encode()) > MAX_DEFINITION_BYTES:
            raise HTTPException(status_code=413, detail="This environment is too large to save.")
        row.variables_enc = _seal(variables)
    if body.is_active is not None:
        if body.is_active:
            # One active environment per user.
            db.query(RbEnvironment).filter(RbEnvironment.owner == owner, RbEnvironment.id != eid).update(
                {RbEnvironment.is_active: False}, synchronize_session=False)
        row.is_active = bool(body.is_active)
    db.commit()
    return {"ok": True}


@request_builder_router.delete("/environments/{eid}")
async def delete_environment(eid: str, request: Request, db: Session = Depends(get_db)):
    db.query(RbEnvironment).filter(RbEnvironment.id == eid, RbEnvironment.owner == _owner(request)).delete(synchronize_session=False)
    db.commit()
    return {"ok": True}


# ──────────────────────────────────────────────────────────
# History
# ──────────────────────────────────────────────────────────


@request_builder_router.get("/history")
async def get_history(request: Request, limit: int = 100, db: Session = Depends(get_db)):
    rows = (db.query(RbHistory).filter(RbHistory.owner == _owner(request))
            .order_by(RbHistory.created_at.desc()).limit(max(1, min(limit, MAX_HISTORY))).all())
    return [
        {"id": r.id, "method": r.method, "url": _open(r.url_enc, ""), "status": r.status, "time_ms": r.time_ms,
         "size_bytes": r.size_bytes, "definition": _open(r.definition_enc, {}), "created_at": r.created_at}
        for r in rows
    ]


@request_builder_router.delete("/history")
async def clear_history(request: Request, db: Session = Depends(get_db)):
    db.query(RbHistory).filter(RbHistory.owner == _owner(request)).delete(synchronize_session=False)
    db.commit()
    return {"ok": True}


# ──────────────────────────────────────────────────────────
# Import / export
# ──────────────────────────────────────────────────────────


def _postman_item_to_definition(item: Dict) -> Optional[Dict]:
    req = item.get("request")
    if not req:
        return None
    if isinstance(req, str):
        return RequestDefinition(method="GET", url=req).model_dump()

    url = req.get("url", "")
    params: List[Dict] = []
    if isinstance(url, dict):
        for q in url.get("query", []) or []:
            params.append({"key": q.get("key", ""), "value": q.get("value", "") or "", "enabled": not q.get("disabled", False)})
        url = url.get("raw", "")
        # strip query from raw url since we carry it in params
        if "?" in url and params:
            url = url.split("?", 1)[0]

    headers = [
        {"key": h.get("key", ""), "value": h.get("value", "") or "", "enabled": not h.get("disabled", False)}
        for h in (req.get("header") or [])
    ]

    auth = {"type": "none"}
    pauth = req.get("auth") or {}
    ptype = pauth.get("type")
    def _authval(section, key):
        for entry in pauth.get(section, []) or []:
            if entry.get("key") == key:
                return entry.get("value")
        return None
    if ptype == "bearer":
        auth = {"type": "bearer", "token": _authval("bearer", "token") or ""}
    elif ptype == "basic":
        auth = {"type": "basic", "username": _authval("basic", "username") or "", "password": _authval("basic", "password") or ""}
    elif ptype == "apikey":
        auth = {
            "type": "apikey",
            "key": _authval("apikey", "key") or "",
            "value": _authval("apikey", "value") or "",
            "add_to": "query" if _authval("apikey", "in") == "query" else "header",
        }

    body = {"mode": "none"}
    pbody = req.get("body") or {}
    mode = pbody.get("mode")
    if mode == "raw":
        lang = ((pbody.get("options") or {}).get("raw") or {}).get("language", "")
        body = {"mode": "json" if lang == "json" else "raw", "raw": pbody.get("raw", "")}
    elif mode == "urlencoded":
        body = {
            "mode": "urlencoded",
            "urlencoded": [
                {"key": e.get("key", ""), "value": e.get("value", "") or "", "enabled": not e.get("disabled", False)}
                for e in pbody.get("urlencoded", []) or []
            ],
        }
    elif mode == "formdata":
        body = {
            "mode": "formdata",
            "formdata": [
                {"key": e.get("key", ""), "value": e.get("value", "") or "", "enabled": not e.get("disabled", False)}
                for e in pbody.get("formdata", []) or []
                if e.get("type") != "file"
            ],
        }
    elif mode == "graphql":
        gql = pbody.get("graphql") or {}
        body = {"mode": "graphql", "graphql_query": gql.get("query", ""), "graphql_variables": gql.get("variables", "")}

    return RequestDefinition(
        method=req.get("method", "GET"),
        url=url if isinstance(url, str) else "",
        params=params,
        headers=headers,
        auth=auth,
        body=body,
    ).model_dump()


def _flatten_postman_items(items: List[Dict], prefix: str = "") -> List[Dict]:
    out = []
    for item in items or []:
        name = item.get("name", "Request")
        if "item" in item:  # folder
            out.extend(_flatten_postman_items(item["item"], prefix=f"{prefix}{name} / "))
        else:
            d = _postman_item_to_definition(item)
            if d:
                out.append({"name": f"{prefix}{name}", "definition": d})
    return out


@request_builder_router.post("/import/postman")
async def import_postman(request: Request, body: PostmanImportBody, db: Session = Depends(get_db)):
    owner = _owner(request)
    if len(body.collection_json.encode()) > 10_000_000:
        raise HTTPException(status_code=413, detail="This collection file is too large to import.")
    try:
        data = json.loads(body.collection_json)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="This is not a Postman collection.")

    info = data.get("info") or {}
    flat = _flatten_postman_items(data.get("item", []))
    if not flat:
        raise HTTPException(status_code=400, detail="No requests found in collection")

    _check_request_room(db, owner, adding=len(flat))
    col = _create_collection(db, owner, info.get("name") or "Imported Collection")
    now = time.time()
    for i, entry in enumerate(flat):
        db.add(RbRequest(id=uuid.uuid4().hex, owner=owner, collection_id=col.id,
                         name=_clean_name(entry["name"], "Untitled Request"), sort=i,
                         definition_enc=_seal_definition(RequestDefinition(**entry["definition"])),
                         created_at=now, updated_at=now))
    db.commit()
    return {"id": col.id, "name": col.name, "imported": len(flat)}


@request_builder_router.get("/collections/{cid}/export")
async def export_postman(cid: str, request: Request, db: Session = Depends(get_db)):
    owner = _owner(request)
    col = _collection(db, owner, cid)
    reqs = (db.query(RbRequest).filter(RbRequest.owner == owner, RbRequest.collection_id == cid)
            .order_by(RbRequest.sort, RbRequest.created_at).all())

    items = []
    for r in reqs:
        d = RequestDefinition(**_open(r.definition_enc, {"url": ""}))
        url_raw = d.url
        query = [
            {"key": p.key, "value": p.value, **({"disabled": True} if not p.enabled else {})}
            for p in d.params
            if p.key
        ]
        pm_req: Dict[str, Any] = {
            "method": d.method,
            "header": [
                {"key": h.key, "value": h.value, **({"disabled": True} if not h.enabled else {})}
                for h in d.headers
                if h.key
            ],
            "url": {"raw": url_raw, "query": query} if query else url_raw,
        }
        if d.auth.type == "bearer":
            pm_req["auth"] = {"type": "bearer", "bearer": [{"key": "token", "value": d.auth.token or "", "type": "string"}]}
        elif d.auth.type == "basic":
            pm_req["auth"] = {
                "type": "basic",
                "basic": [
                    {"key": "username", "value": d.auth.username or "", "type": "string"},
                    {"key": "password", "value": d.auth.password or "", "type": "string"},
                ],
            }
        elif d.auth.type == "apikey":
            pm_req["auth"] = {
                "type": "apikey",
                "apikey": [
                    {"key": "key", "value": d.auth.key or "", "type": "string"},
                    {"key": "value", "value": d.auth.value or "", "type": "string"},
                    {"key": "in", "value": d.auth.add_to, "type": "string"},
                ],
            }
        b = d.body
        if b.mode in ("json", "raw") and b.raw:
            pm_req["body"] = {
                "mode": "raw",
                "raw": b.raw,
                "options": {"raw": {"language": "json" if b.mode == "json" else "text"}},
            }
        elif b.mode == "urlencoded":
            pm_req["body"] = {"mode": "urlencoded", "urlencoded": [{"key": e.key, "value": e.value} for e in b.urlencoded]}
        elif b.mode == "formdata":
            pm_req["body"] = {"mode": "formdata", "formdata": [{"key": e.key, "value": e.value, "type": "text"} for e in b.formdata]}
        elif b.mode == "graphql":
            pm_req["body"] = {"mode": "graphql", "graphql": {"query": b.graphql_query or "", "variables": b.graphql_variables or ""}}

        items.append({"name": r.name, "request": pm_req})

    return {
        "info": {
            "name": col.name,
            "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
            "_postman_id": col.id,
        },
        "item": items,
    }


# ──────────────────────────────────────────────────────────
# cURL import
# ──────────────────────────────────────────────────────────


@request_builder_router.post("/import/curl")
async def import_curl(body: CurlImportBody):
    text = body.curl.strip()
    # Join line continuations
    text = re.sub(r"\\\s*\n", " ", text)
    if not re.match(r"curl(\.exe)?\s", text, re.I):
        raise HTTPException(status_code=400, detail="Paste a command that starts with curl.")
    text = text.split(None, 1)[1].strip()

    try:
        tokens = shlex.split(text)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Could not parse cURL: {e}")

    method = None
    url = ""
    headers: List[Dict] = []
    data_parts: List[str] = []
    is_form = False
    formdata: List[Dict] = []
    user = None

    i = 0
    while i < len(tokens):
        t = tokens[i]
        if t in ("-X", "--request") and i + 1 < len(tokens):
            method = tokens[i + 1].upper()
            i += 2
        elif t in ("-H", "--header") and i + 1 < len(tokens):
            raw = tokens[i + 1]
            if ":" in raw:
                k, v = raw.split(":", 1)
                headers.append({"key": k.strip(), "value": v.strip(), "enabled": True})
            i += 2
        elif t in ("-d", "--data", "--data-raw", "--data-binary", "--data-ascii", "--data-urlencode") and i + 1 < len(tokens):
            data_parts.append(tokens[i + 1])
            i += 2
        elif t in ("-F", "--form") and i + 1 < len(tokens):
            is_form = True
            raw = tokens[i + 1]
            if "=" in raw:
                k, v = raw.split("=", 1)
                formdata.append({"key": k, "value": v.lstrip("@"), "enabled": True})
            i += 2
        elif t in ("-u", "--user") and i + 1 < len(tokens):
            user = tokens[i + 1]
            i += 2
        elif t in ("-L", "--location", "-s", "--silent", "-k", "--insecure", "--compressed", "-i", "--include", "-v", "--verbose"):
            i += 1
        elif t in ("-o", "--output", "-A", "--user-agent", "-e", "--referer", "-b", "--cookie", "--connect-timeout", "-m", "--max-time") and i + 1 < len(tokens):
            if t in ("-A", "--user-agent"):
                headers.append({"key": "User-Agent", "value": tokens[i + 1], "enabled": True})
            elif t in ("-e", "--referer"):
                headers.append({"key": "Referer", "value": tokens[i + 1], "enabled": True})
            elif t in ("-b", "--cookie"):
                headers.append({"key": "Cookie", "value": tokens[i + 1], "enabled": True})
            i += 2
        elif not t.startswith("-") and not url:
            url = t
            i += 1
        else:
            i += 1

    if not url:
        raise HTTPException(status_code=400, detail="No URL found in cURL command")

    body_cfg: Dict[str, Any] = {"mode": "none"}
    if is_form:
        body_cfg = {"mode": "formdata", "formdata": formdata}
    elif data_parts:
        joined = "&".join(data_parts) if len(data_parts) > 1 else data_parts[0]
        content_type = next((h["value"] for h in headers if h["key"].lower() == "content-type"), "")
        stripped = joined.strip()
        if "json" in content_type.lower() or stripped.startswith("{") or stripped.startswith("["):
            body_cfg = {"mode": "json", "raw": joined}
        else:
            pairs = []
            for part in joined.split("&"):
                if "=" in part:
                    k, v = part.split("=", 1)
                    pairs.append({"key": k, "value": v, "enabled": True})
            body_cfg = {"mode": "urlencoded", "urlencoded": pairs} if pairs else {"mode": "raw", "raw": joined}

    auth_cfg: Dict[str, Any] = {"type": "none"}
    if user:
        u, _, p = user.partition(":")
        auth_cfg = {"type": "basic", "username": u, "password": p}

    if method is None:
        method = "POST" if (data_parts or is_form) else "GET"

    # Split query string off the URL into params
    params: List[Dict] = []
    if "?" in url:
        url, _, qs = url.partition("?")
        for part in qs.split("&"):
            if part:
                k, _, v = part.partition("=")
                params.append({"key": k, "value": v, "enabled": True})

    definition = RequestDefinition(
        method=method, url=url, params=params, headers=headers, auth=auth_cfg, body=body_cfg
    )
    return {"definition": definition.model_dump()}


# ──────────────────────────────────────────────────────────
# Suggested checks
# ──────────────────────────────────────────────────────────
#
# Drafts checks for a request from the response it just returned. Every check
# offered is one that passes against that response: the AI only chooses which
# facts are worth pinning, it never supplies the values. Without an AI
# provider (or when the call fails) a fixed set of rules does the choosing.
#
# What leaves this server: the method, the URL without its query string, the
# status, the content type, and the response's field paths with short scalar
# values. Never request headers, credentials, or the whole body.

CHECK_KINDS = {"status_equals", "body_contains", "json_path_equals", "time_below_ms", "header_exists"}
MAX_SUGGESTED_CHECKS = 8
MAX_SUGGEST_BODY_BYTES = 200_000
_MAX_LEAVES = 40
_MAX_LEAF_CHARS = 60
# Field names whose values change from one call to the next.
_VOLATILE_NAME = re.compile(
    r"(^|_)(id|uuid|guid|token|secret|password|key|hash|signature|nonce|etag|cursor|session|otp"
    r"|time|date|at|ts|timestamp|created|updated|modified|expires|expiry|ttl|duration|elapsed|latency"
    r"|count|total|balance|amount|price|version|build|ip|trace|request|random|seed)(_|$)", re.IGNORECASE)
_VOLATILE_VALUE = re.compile(
    r"^(\d{4}-\d{2}-\d{2}([T ].*)?"                       # dates
    r"|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"   # uuid
    r"|[A-Za-z0-9_\-]{24,}"                                 # opaque ids, tokens
    r"|eyJ[\w\-]+\.[\w\-]+\.[\w\-]*"                     # JWT
    r"|\d{10,})$", re.IGNORECASE)                           # epoch seconds / millis


class SuggestChecksBody(BaseModel):
    method: str = "GET"
    url: str = ""
    status: int
    time_ms: float = 0
    headers: List[KV] = []
    body: Optional[str] = None
    existing: List[Assertion] = []


def _js_string(value: Any) -> str:
    """The text the workbench compares against: JavaScript's String(value)."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def _snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).replace("-", "_")


def _stable_leaves(parsed: Any) -> List[Dict[str, str]]:
    """Scalar fields of a JSON body that look like fixed facts, as {path, value}."""
    leaves: List[Dict[str, str]] = []

    def walk(node: Any, path: str, depth: int) -> None:
        if len(leaves) >= _MAX_LEAVES or depth > 4:
            return
        if isinstance(node, dict):
            for key, child in node.items():
                if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z_][\w\-]*", key):
                    continue
                walk(child, f"{path}.{key}", depth + 1)
        elif isinstance(node, list):
            if node:                      # the first item stands for the list
                walk(node[0], f"{path}[0]", depth + 1)
        else:
            name = path.rsplit(".", 1)[-1].split("[")[0]
            if isinstance(node, float) and not node.is_integer():
                return
            text = _js_string(node)
            if (not text or text != text.strip() or len(text) > _MAX_LEAF_CHARS
                    or _VOLATILE_NAME.search(_snake(name)) or _VOLATILE_VALUE.match(text)):
                return
            leaves.append({"path": path, "value": text})

    walk(parsed, "$", 0)
    return leaves


def _time_budget(time_ms: float) -> str:
    """A round limit comfortably above what the response took."""
    for limit in (200, 500, 1000, 2000, 5000, 10000, 30000, 60000):
        if time_ms * 2 <= limit:
            return str(limit)
    return str(int(math.ceil(time_ms * 2 / 1000.0) * 1000))


def _rule_checks(status: int, time_ms: float, content_type: str, leaves: List[Dict[str, str]]) -> List[Dict[str, str]]:
    checks = [{"type": "status_equals", "target": "", "value": str(status)}]
    if time_ms > 0:
        checks.append({"type": "time_below_ms", "target": "", "value": _time_budget(time_ms)})
    if content_type:
        checks.append({"type": "header_exists", "target": "Content-Type", "value": ""})
    # Booleans and short words (status: "ok") are the likeliest contract facts.
    ranked = sorted(leaves, key=lambda leaf: (leaf["value"] not in ("true", "false"), leaf["path"].count("."), len(leaf["value"])))
    for leaf in ranked[:3]:
        checks.append({"type": "json_path_equals", "target": leaf["path"], "value": leaf["value"]})
    return checks


_SUGGEST_SYSTEM = (
    "You choose regression checks for one API response. Reply with JSON only: "
    '{"checks": [{"type": ..., "target": ..., "value": ...}]}. Allowed types: '
    '"status_equals" (value = the status), "time_below_ms" (value = a round millisecond limit above the time taken), '
    '"header_exists" (target = a header name from the list), "json_path_equals" (target = a path from the fields list). '
    "Pick at most 8. Prefer fields that state the contract (success flags, status words, types, names, roles, enums) "
    "and skip anything that changes between calls or users. Use only paths and header names given to you."
)


def _ai_checks(method: str, url: str, status: int, time_ms: float, header_names: List[str],
               content_type: str, leaves: List[Dict[str, str]]) -> Optional[List[Dict[str, Any]]]:
    if not ai.has_provider():
        return None
    parts = urlparse(url)
    facts = {
        "request": f"{method.upper()} {parts.scheme}://{parts.netloc}{parts.path}",
        "status": status, "time_ms": round(time_ms), "content_type": content_type,
        "headers": header_names[:40], "fields": leaves,
    }
    try:
        answer = ai.chat_json([
            {"role": "system", "content": _SUGGEST_SYSTEM},
            {"role": "user", "content": json.dumps(facts)},
        ], tier="bulk", max_tokens=700)
    except Exception as exc:
        logger.warning("Check suggestion by AI failed: %s", type(exc).__name__)
        return None
    checks = answer.get("checks") if isinstance(answer, dict) else None
    return checks if isinstance(checks, list) else None


@request_builder_router.post("/suggest-checks")
@limiter.limit("20/minute")
async def suggest_checks(request: Request, body: SuggestChecksBody):
    if body.body is not None and len(body.body.encode("utf-8", "ignore")) > MAX_SUGGEST_BODY_BYTES:
        raise HTTPException(status_code=413, detail="The response is too large to draft checks from.")

    headers = {h.key.lower(): h for h in body.headers if h.key}
    content_type = headers["content-type"].value.split(";")[0].strip() if "content-type" in headers else ""
    leaves: List[Dict[str, str]] = []
    if body.body:
        try:
            leaves = _stable_leaves(json.loads(body.body))
        except ValueError:
            leaves = []
    by_path = {leaf["path"]: leaf["value"] for leaf in leaves}

    proposed = _ai_checks(body.method, body.url, body.status, body.time_ms,
                          [h.key for h in headers.values()], content_type, leaves)
    source = "ai" if proposed else "rules"
    if not proposed:
        proposed = _rule_checks(body.status, body.time_ms, content_type, leaves)

    # Whatever chose them, only checks that hold for this response are returned,
    # and the values are the response's own, not the chooser's.
    taken = {(t.type, t.target.lower()) for t in body.existing}
    checks: List[Dict[str, Any]] = []
    for item in proposed:
        if not isinstance(item, dict) or item.get("type") not in CHECK_KINDS:
            continue
        kind, target = item["type"], str(item.get("target") or "")
        if kind == "status_equals":
            target, value = "", str(body.status)
        elif kind == "time_below_ms":
            try:
                limit = float(item.get("value"))
            except (TypeError, ValueError):
                continue
            if not math.isfinite(limit) or limit <= body.time_ms or limit > 600_000:
                continue
            target, value = "", str(int(limit))
        elif kind == "header_exists":
            if target.lower() not in headers:
                continue
            target, value = headers[target.lower()].key, ""
        elif kind == "json_path_equals":
            if target not in by_path:
                continue
            value = by_path[target]
        else:                               # body_contains: free text is not offered
            continue
        if (kind, target.lower()) in taken:
            continue
        taken.add((kind, target.lower()))
        checks.append({"type": kind, "target": target, "value": value, "enabled": True})
        if len(checks) >= MAX_SUGGESTED_CHECKS:
            break
    return {"checks": checks, "source": source}
