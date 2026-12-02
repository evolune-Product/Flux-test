"""
ai.py — Flasqo's AI provider layer
──────────────────────────────────────────────────────────────────────────────
One place for every LLM call in the backend. Anthropic (Claude) is the primary
provider; OpenAI is the fallback used only when Anthropic is unavailable or a
call fails. Centralising this means the model, credentials, JSON handling and
error behaviour live in a single file instead of being duplicated across ~15
call sites.

Model tiers (overridable via env):
  • analysis → claude-opus-5-5   — deep reasoning (root-cause analysis, reports)
  • bulk     → claude-sonnet-5-5 — high-volume generation (test cases)

Usage:
    from ai import chat, chat_json
    text   = chat([{"role": "user", "content": "..."}], tier="bulk", max_tokens=2000)
    data   = chat_json([{"role": "system", "content": "..."},
                        {"role": "user", "content": "..."}], tier="analysis")

Credentials (env):
  ANTHROPIC_API_KEY  — enables the Claude provider (primary)
  OPENAI_API_KEY     — enables the OpenAI fallback
If neither is set, chat() raises. If only one is set, that provider is used.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("flasqo.ai")

# ── Configuration ──────────────────────────────────────────────────────────────
# Provider keys are read lazily (at call time) so this module works regardless of
# whether it is imported before or after the app loads its .env.
def _anthropic_key() -> Optional[str]:
    return os.getenv("ANTHROPIC_API_KEY")


def _openai_key() -> Optional[str]:
    return os.getenv("OPENAI_API_KEY")


# Claude models by tier (override via env without code changes).
MODEL_ANALYSIS = os.getenv("FLASQO_MODEL_ANALYSIS", "claude-opus-5-5")
MODEL_BULK = os.getenv("FLASQO_MODEL_BULK", "claude-sonnet-5-5")

# OpenAI models used only on fallback, by tier.
_OPENAI_FALLBACK_MODEL = {
    "analysis": os.getenv("FLASQO_OPENAI_FALLBACK_ANALYSIS", "gpt-4o"),
    "bulk": os.getenv("FLASQO_OPENAI_FALLBACK_BULK", "gpt-4o"),
}

_DEFAULT_MAX_TOKENS = 2048

# Lazily-constructed clients (never built at import time).
_anthropic_client = None
_openai_client = None


def _model_for(tier: str) -> str:
    return MODEL_ANALYSIS if tier == "analysis" else MODEL_BULK


def _get_anthropic():
    """Return a cached Anthropic client, or None if unavailable."""
    global _anthropic_client
    key = _anthropic_key()
    if not key:
        return None
    if _anthropic_client is None:
        try:
            import anthropic
            _anthropic_client = anthropic.Anthropic(api_key=key)
        except Exception as e:  # pragma: no cover - import/config failure
            logger.warning("Could not initialise Anthropic client: %s", e)
            return None
    return _anthropic_client


def _get_openai():
    """Return a cached OpenAI client, or None if unavailable."""
    global _openai_client
    key = _openai_key()
    if not key:
        return None
    if _openai_client is None:
        try:
            from openai import OpenAI
            _openai_client = OpenAI(api_key=key)
        except Exception as e:  # pragma: no cover
            logger.warning("Could not initialise OpenAI client: %s", e)
            return None
    return _openai_client


# ── Message adaptation ─────────────────────────────────────────────────────────

def _split_system(messages: List[Dict[str, str]]) -> Tuple[Optional[str], List[Dict[str, str]]]:
    """
    OpenAI puts the system prompt in the messages list as role='system'.
    Anthropic takes it as a separate top-level argument. Split it out and keep
    only user/assistant turns in order.
    """
    system_parts: List[str] = []
    convo: List[Dict[str, str]] = []
    for m in messages:
        role = m.get("role")
        content = m.get("content", "")
        if role == "system":
            if content:
                system_parts.append(content if isinstance(content, str) else str(content))
        else:
            convo.append({"role": role, "content": content})
    system = "\n\n".join(system_parts) if system_parts else None
    return system, convo


_JSON_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)


def _extract_json(text: str) -> Any:
    """
    Tolerantly parse JSON from a model response: handle ```json fences and
    leading/trailing prose by falling back to the first balanced {...} or [...].
    Raises ValueError if nothing parses.
    """
    if text is None:
        raise ValueError("empty response")
    s = text.strip()
    # Fast path.
    try:
        return json.loads(s)
    except Exception:
        pass
    # Code-fence path.
    m = _JSON_FENCE_RE.search(s)
    if m:
        try:
            return json.loads(m.group(1))
        except Exception:
            pass
    # First balanced object/array.
    for opener, closer in (("{", "}"), ("[", "]")):
        start = s.find(opener)
        end = s.rfind(closer)
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(s[start:end + 1])
            except Exception:
                continue
    raise ValueError("response did not contain valid JSON")


# ── Provider calls ─────────────────────────────────────────────────────────────

_DATA_URL_RE = re.compile(r"^data:([^;]+);base64,(.*)$", re.DOTALL)


def _to_anthropic_content(content: Any) -> Any:
    """Convert OpenAI-style message content to Anthropic blocks.

    A plain string is returned unchanged. A list of OpenAI parts
    ({"type":"text",...} / {"type":"image_url","image_url":{"url":...}}) is
    converted to Anthropic content blocks, so multimodal (vision) calls written
    for the OpenAI client work on Claude too. Base64 `data:` URLs become base64
    image blocks; http(s) URLs become url image blocks.
    """
    if not isinstance(content, list):
        return content
    blocks: List[Dict[str, Any]] = []
    for part in content:
        if not isinstance(part, dict):
            blocks.append({"type": "text", "text": str(part)})
            continue
        ptype = part.get("type")
        if ptype == "text":
            blocks.append({"type": "text", "text": part.get("text", "")})
        elif ptype == "image_url":
            url = (part.get("image_url") or {}).get("url", "")
            m = _DATA_URL_RE.match(url or "")
            if m:
                blocks.append({"type": "image", "source": {
                    "type": "base64", "media_type": m.group(1), "data": m.group(2)}})
            elif url:
                blocks.append({"type": "image", "source": {"type": "url", "url": url}})
        elif ptype == "image":
            blocks.append(part)  # already an Anthropic image block
        else:
            blocks.append({"type": "text", "text": str(part.get("text", part))})
    return blocks


def _anthropic_chat(model: str, system: Optional[str], convo: List[Dict[str, str]],
                    max_tokens: int, as_json: bool) -> str:
    client = _get_anthropic()
    if client is None:
        raise RuntimeError("Anthropic client unavailable")
    sys_text = system or ""
    if as_json:
        sys_text = (sys_text + "\n\nRespond with ONLY valid JSON — no prose, no code fences.").strip()
    convo = [{"role": m.get("role", "user"),
              "content": _to_anthropic_content(m.get("content", ""))} for m in convo]
    kwargs: Dict[str, Any] = {"model": model, "max_tokens": max_tokens, "messages": convo}
    if sys_text:
        kwargs["system"] = sys_text
    # Note: no temperature — current Claude models reject sampling params.
    resp = client.messages.create(**kwargs)
    return "".join(
        getattr(b, "text", "") for b in resp.content if getattr(b, "type", None) == "text"
    )


def _openai_chat(model: str, messages: List[Dict[str, str]], max_tokens: int,
                 as_json: bool, temperature: Optional[float]) -> str:
    client = _get_openai()
    if client is None:
        raise RuntimeError("OpenAI client unavailable")
    kwargs: Dict[str, Any] = {"model": model, "messages": messages, "max_tokens": max_tokens}
    if temperature is not None:
        kwargs["temperature"] = temperature
    if as_json:
        kwargs["response_format"] = {"type": "json_object"}
    resp = client.chat.completions.create(**kwargs)
    return resp.choices[0].message.content or ""


# ── Public API ─────────────────────────────────────────────────────────────────

def chat(
    messages: List[Dict[str, str]],
    *,
    tier: str = "analysis",
    max_tokens: int = _DEFAULT_MAX_TOKENS,
    as_json: bool = False,
    temperature: Optional[float] = None,
) -> Any:
    """
    Run a chat completion. Anthropic first, OpenAI on failure.

    messages: OpenAI-style list; a role='system' entry is handled correctly.
    tier: "analysis" (Opus) or "bulk" (Sonnet).
    as_json: when True, returns a parsed dict/list instead of raw text.
    temperature: used ONLY by the OpenAI fallback (Claude ignores it).
    """
    system, convo = _split_system(messages)
    if not convo:
        raise ValueError("chat() requires at least one user/assistant message")
    model = _model_for(tier)

    # Primary: Anthropic.
    if _get_anthropic() is not None:
        try:
            text = _anthropic_chat(model, system, convo, max_tokens, as_json)
            return _extract_json(text) if as_json else text
        except Exception as e:
            logger.warning("Anthropic call failed (%s); falling back to OpenAI.", e)

    # Fallback: OpenAI.
    if _get_openai() is not None:
        text = _openai_chat(_OPENAI_FALLBACK_MODEL.get(tier, "gpt-4o"),
                            messages, max_tokens, as_json, temperature)
        return _extract_json(text) if as_json else text

    raise RuntimeError(
        "No AI provider available — set ANTHROPIC_API_KEY (preferred) or OPENAI_API_KEY."
    )


def chat_json(messages: List[Dict[str, str]], **kwargs) -> Any:
    """Convenience wrapper: chat(..., as_json=True)."""
    kwargs["as_json"] = True
    return chat(messages, **kwargs)


def provider_status() -> Dict[str, Any]:
    """Diagnostic snapshot of which providers are configured."""
    return {
        "anthropic_configured": bool(_anthropic_key()),
        "openai_configured": bool(_openai_key()),
        "model_analysis": MODEL_ANALYSIS,
        "model_bulk": MODEL_BULK,
    }


def has_provider() -> bool:
    """True if any AI provider is configured (Anthropic or OpenAI)."""
    return bool(_anthropic_key() or _openai_key())


# ── OpenAI-compatible adapter ────────────────────────────────────────────────
# Lets existing call sites that use `client.chat.completions.create(...)` and read
# `response.choices[0].message.content` route through this provider layer with no
# other changes. Construct one per caller with the tier matching its purpose.

class _CompatMessage:
    def __init__(self, content: str):
        self.content = content
        self.role = "assistant"


class _CompatChoice:
    def __init__(self, content: str):
        self.message = _CompatMessage(content)
        self.finish_reason = "stop"


class _CompatResponse:
    def __init__(self, content: str):
        self.choices = [_CompatChoice(content)]


class OpenAICompatClient:
    """Drop-in for the OpenAI client; `.chat.completions.create(...)` -> chat()."""

    def __init__(self, tier: str = "analysis"):
        self.tier = tier
        # Support the client.chat.completions.create(...) attribute chain.
        self.chat = self
        self.completions = self

    def create(self, *, messages, model=None, max_tokens=None,
               temperature=None, response_format=None, **_ignored):
        msgs = list(messages)
        if isinstance(response_format, dict) and response_format.get("type") == "json_object":
            msgs = [{"role": "system",
                     "content": "Respond with ONLY valid JSON — no prose, no code fences."}] + msgs
        text = chat(
            msgs,
            tier=self.tier,
            max_tokens=max_tokens or _DEFAULT_MAX_TOKENS,
            as_json=False,
            temperature=temperature,
        )
        return _CompatResponse(text)


def openai_compat(tier: str = "analysis") -> OpenAICompatClient:
    """Return an OpenAI-API-shaped client that routes through this layer."""
    return OpenAICompatClient(tier)
