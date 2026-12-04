"""Thin LLM wrapper: JSON-schema structured output from Claude or a local Ollama model,
plus a disk cache.

The cache (ai_cache.json) is the PRD's "LLM down during the demo" fallback: run the demo
inputs once before judging and the answers replay even with no network.
"""

import hashlib
import json
import logging
import os
import threading
from pathlib import Path
from typing import Any

from app.config import settings

log = logging.getLogger("llm")

_CACHE_PATH = Path(
    os.environ.get("AI_CACHE_PATH", Path(__file__).resolve().parents[2] / "ai_cache.json")
)
_lock = threading.Lock()
_client = None


class LLMUnavailable(RuntimeError):
    pass


def _get_client():
    global _client
    if _client is None:
        if not settings.anthropic_api_key:
            raise LLMUnavailable("ANTHROPIC_API_KEY not set")
        import anthropic

        _client = anthropic.Anthropic(
            api_key=settings.anthropic_api_key, timeout=settings.ai_timeout_seconds, max_retries=1
        )
    return _client


def _load_cache() -> dict[str, Any]:
    try:
        return json.loads(_CACHE_PATH.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _save_cache(key: str, value: Any) -> None:
    with _lock:
        cache = _load_cache()
        cache[key] = value
        try:
            _CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=1))
        except OSError as e:  # read-only container: the answer is still returned
            log.warning("could not write AI cache %s: %s", _CACHE_PATH, e)


def structured(task: str, system: str, user_text: str, schema: dict, max_tokens: int = 2048,
               meta: dict | None = None, cache: bool = True):
    """Return a dict matching `schema`, from cache, Claude or the local model.

    If `meta` is given, meta["backend"] is set to "cache", "claude" or the local model name.
    cache=False skips the disk cache (one-off answers such as chat replies).
    Raises LLMUnavailable when every configured backend fails.
    """
    meta = {} if meta is None else meta
    key = hashlib.sha256(f"{task}\n{system}\n{user_text}".encode()).hexdigest()
    cached = _load_cache().get(key) if cache else None
    if cached is not None:
        meta["backend"] = "cache"
        return cached

    backends = [("claude", _claude)]
    if settings.local_llm_url:
        local = (settings.local_llm_model, _local)
        backends = [local, *backends] if settings.local_llm_first else [*backends, local]
    errors = []
    for name, backend in backends:
        try:
            data = backend(system, user_text, schema, max_tokens)
        except LLMUnavailable as e:
            errors.append(str(e))
            continue
        if cache:
            _save_cache(key, data)
        meta["backend"] = name
        return data
    raise LLMUnavailable("; ".join(errors))


def _claude(system: str, user_text: str, schema: dict, max_tokens: int) -> dict:
    client = _get_client()
    import anthropic

    try:
        response = client.messages.create(
            model=settings.anthropic_model,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": user_text}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}},
        )
    except anthropic.RateLimitError as e:
        raise LLMUnavailable(f"rate limited: {e}") from e
    except anthropic.APIStatusError as e:
        raise LLMUnavailable(f"API error {e.status_code}") from e
    except anthropic.APIConnectionError as e:
        raise LLMUnavailable(f"connection error: {e}") from e

    if response.stop_reason in ("refusal", "max_tokens"):
        raise LLMUnavailable(f"stop_reason={response.stop_reason}")
    text = next((b.text for b in response.content if b.type == "text"), None)
    if text is None:
        raise LLMUnavailable("no text block in response")
    return json.loads(text)


def _local(system: str, user_text: str, schema: dict, max_tokens: int) -> dict:
    """Ollama /api/chat. `format` constrains decoding to the JSON schema."""
    import httpx

    # Short connect timeout: an offline home PC should fail fast, not stall the request.
    timeout = httpx.Timeout(settings.local_llm_timeout_seconds, connect=3.0)
    try:
        response = httpx.post(
            f"{settings.local_llm_url.rstrip('/')}/api/chat",
            json={
                "model": settings.local_llm_model,
                "stream": False,
                "format": schema,
                "options": {"temperature": 0, "num_predict": max_tokens},
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user_text},
                ],
            },
            timeout=timeout,
        )
        response.raise_for_status()
        body = response.json()
        data = json.loads(body["message"]["content"])
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as e:
        raise LLMUnavailable(f"local LLM: {e!r}") from e

    if body.get("done_reason") == "length":
        raise LLMUnavailable("local LLM: output truncated")
    if not isinstance(data, dict) or set(schema.get("required", [])) - data.keys():
        raise LLMUnavailable("local LLM: output does not match schema")
    return data
