"""
Rate limiting for the whole backend — one client-IP rule, one store, one place.

Imports nothing from the app, so every module (including the isolated optional
routers) can use it.

Three layers, all counted per client IP:

1. A default limit on every route (``RATE_LIMIT_DEFAULT``), applied by
   ``default_limit_middleware``. Counted per route. ``exempt`` opts a route out.
2. ``@limiter.limit("5/minute")`` (slowapi) on a route that takes
   ``request: Request``.
3. ``dependencies=[Depends(rate_limited("10/minute", "scope"))]`` for a tighter
   limit that needs no change to the endpoint's signature. Routes that share a
   scope share one counter.

Layers 2 and 3 run in addition to the default.

Where the counts live: ``RATE_LIMIT_STORAGE_URI``, else ``REDIS_URL``. With
neither set they are kept in each worker's memory, so with N Gunicorn workers a
client can make up to N times the limit. With a Redis address
(``redis://localhost:6379/0``) every worker counts against the same numbers. If
Redis is missing or stops answering, counting falls back to worker memory
instead of failing requests. ``RATE_LIMIT_ENABLED=False`` turns limiting off.

Client IP: ``X-Forwarded-For`` is trusted only when the request arrives from a
private or loopback address (the reverse proxy), and the address read from it
is the one the proxy itself appended — never the first entry, which the client
controls. ``TRUSTED_PROXY_HOPS`` is the number of proxies in front of the app
(1 for Nginx alone, 2 for a CDN in front of Nginx).
"""

import ipaddress
import logging
import os
import time

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from limits import parse
from limits.storage import storage_from_string
from limits.strategies import STRATEGIES
from slowapi import Limiter
from starlette.routing import Match

logger = logging.getLogger(__name__)

STORAGE_URI = (os.getenv("RATE_LIMIT_STORAGE_URI", "").strip()
               or os.getenv("REDIS_URL", "").strip() or "memory://")
SHARED_STORE = not STORAGE_URI.startswith("memory://")
ENABLED = os.getenv("RATE_LIMIT_ENABLED", "True").strip().lower() not in ("false", "0", "no", "off")
DEFAULT_LIMIT = os.getenv("RATE_LIMIT_DEFAULT", "240/minute").strip()
AUTH_LIMIT = os.getenv("RATE_LIMIT_AUTH_PER_MINUTE", "5") + "/minute"
_STRATEGY = "moving-window"
_TOO_MANY = "Too many requests; please wait a moment."
_RETRY_STORE_AFTER = 30.0                # seconds to count locally before trying a failed store again
# A slow or dead store must cost a request a moment, not hang it.
_STORAGE_OPTIONS = {"socket_connect_timeout": 1, "socket_timeout": 1} if SHARED_STORE else {}

if SHARED_STORE:
    try:
        storage_from_string(STORAGE_URI, **_STORAGE_OPTIONS)
    except Exception as exc:             # unknown scheme, or the client library is not installed
        logger.error("Rate-limit store %s unusable (%s); counting per worker",
                     STORAGE_URI.split("://")[0], type(exc).__name__)
        STORAGE_URI, SHARED_STORE, _STORAGE_OPTIONS = "memory://", False, {}

try:
    _PROXY_HOPS = max(1, int(os.getenv("TRUSTED_PROXY_HOPS", "1")))
except ValueError:
    _PROXY_HOPS = 1


def _is_proxy(host: str) -> bool:
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_private


def get_client_ip(request: Request) -> str:
    """The address to count a request against."""
    peer = request.client.host if request.client else ""
    if peer and not _is_proxy(peer):
        return peer                      # reached directly: the header is the client's to forge
    chain = [p.strip() for p in request.headers.get("X-Forwarded-For", "").split(",") if p.strip()]
    if chain:
        candidate = chain[-_PROXY_HOPS] if len(chain) >= _PROXY_HOPS else chain[0]
        try:
            return str(ipaddress.ip_address(candidate))
        except ValueError:
            pass
    return peer or "unknown"


# slowapi serves the `@limiter.limit` decorators; it shares the store and falls
# back to worker memory on its own.
limiter = Limiter(
    key_func=get_client_ip,
    storage_uri=STORAGE_URI,
    storage_options=_STORAGE_OPTIONS,
    strategy=_STRATEGY,
    in_memory_fallback_enabled=SHARED_STORE,
    enabled=ENABLED,
)

_shared = STRATEGIES[_STRATEGY](storage_from_string(STORAGE_URI, **_STORAGE_OPTIONS))
_local = STRATEGIES[_STRATEGY](storage_from_string("memory://")) if SHARED_STORE else _shared
_store_down_until = 0.0


def _hit(item, scope: str, key: str) -> bool:
    """Count one request; False when it is over the limit."""
    global _store_down_until
    if _store_down_until:
        if time.monotonic() < _store_down_until:
            return _local.hit(item, scope, key)
    try:
        allowed = _shared.hit(item, scope, key)
    except Exception as exc:
        if not _store_down_until:
            logger.error("Rate-limit store unreachable (%s); counting per worker until it returns",
                         type(exc).__name__)
        _store_down_until = time.monotonic() + _RETRY_STORE_AFTER
        return _local.hit(item, scope, key)
    if _store_down_until:
        _store_down_until = 0.0
        logger.warning("Rate-limit store is answering again; limits are shared across workers")
    return allowed


def rate_limited(limit: str, scope: str, detail: str = _TOO_MANY):
    """A FastAPI dependency that allows `limit` requests per client IP within `scope`."""
    item = parse(limit)

    def dependency(request: Request) -> None:
        if ENABLED and not _hit(item, scope, get_client_ip(request)):
            raise HTTPException(status_code=429, detail=detail,
                                headers={"Retry-After": str(item.get_expiry())})

    return dependency


_default_item = parse(DEFAULT_LIMIT) if DEFAULT_LIMIT else None
_exempt = set()


def exempt(endpoint):
    """Leave a route out of the default limit (health checks, routes a scan target calls)."""
    _exempt.add(endpoint)
    return endpoint


async def default_limit_middleware(request: Request, call_next):
    """The default limit: per client IP, per route. Unmatched paths are not counted."""
    if ENABLED and _default_item is not None and request.method != "OPTIONS":
        for route in request.app.router.routes:
            # The first full match is the route that will serve the request.
            if route.matches(request.scope)[0] == Match.FULL:
                endpoint = getattr(route, "endpoint", None)
                if endpoint is not None and endpoint not in _exempt and not _hit(
                        _default_item, "route:" + getattr(route, "path", ""), get_client_ip(request)):
                    return JSONResponse(
                        status_code=429, content={"detail": _TOO_MANY},
                        headers={"Retry-After": str(_default_item.get_expiry())})
                break
    return await call_next(request)
