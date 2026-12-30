"""Adaptive local AI provider for DataPrism AI."""

import json
import logging
import os
import time
import threading
from contextvars import ContextVar
import urllib.request
import urllib.error


logger = logging.getLogger(__name__)

AI_MODEL = os.getenv(
    "DATAPRISM_AI_MODEL",
    os.getenv("ECLIPSE_AI_MODEL", "qwen2.5:3b")
)

ADVANCED_MODEL = os.getenv(
    "DATAPRISM_ADVANCED_MODEL",
    "qwen3.5:4b"
)

FALLBACK_MODEL = os.getenv(
    "DATAPRISM_FALLBACK_MODEL",
    "qwen2.5:3b"
)

AI_BASE_URL = "http://127.0.0.1:11434/v1"
OLLAMA_URL = "http://127.0.0.1:11434"

CONTEXT_SIZE = 4096
REQUEST_TIMEOUT = 120

MODEL_LOCK = threading.RLock()


MODEL_ATTEMPTS = ContextVar(
    "dataprism_model_attempts", default=()
)

MODELS_USED = ContextVar(
    "dataprism_models_used", default=()
)



class AIProviderError(Exception):
    """Raised when the local AI provider fails."""
    pass


def _request(path, payload=None, timeout=REQUEST_TIMEOUT):

    data = (
        json.dumps(payload).encode("utf-8")
        if payload is not None
        else None
    )

    request = urllib.request.Request(
        OLLAMA_URL + path,
        data=data,
        headers={"Content-Type": "application/json"}
    )

    try:
        with urllib.request.urlopen(
            request,
            timeout=timeout
        ) as response:
            return json.load(response)

    except (OSError, ValueError) as error:
        raise AIProviderError(
            "Unable to communicate with the local AI model."
        ) from error


def _available_models():

    result = _request("/api/tags", timeout=5)

    return [
        model.get("name", model.get("model"))
        for model in result.get("models", [])
    ]


def _prepare_model(model):

    managed_models = {
        AI_MODEL,
        ADVANCED_MODEL,
        FALLBACK_MODEL,
    }

    running = _request("/api/ps", timeout=5)

    for entry in running.get("models", []):

        active = entry.get("name", entry.get("model"))

        if active in managed_models and active != model:

            _request(
                "/api/generate",
                {
                    "model": active,
                    "keep_alive": 0
                },
                timeout=30
            )


def _generate(
    messages,
    model,
    temperature,
    max_tokens,
    think=False
):

    MODEL_ATTEMPTS.set(
        MODEL_ATTEMPTS.get() + (model,)
    )

    _prepare_model(model)

    start = time.perf_counter()

    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "think": think,
        "keep_alive": "2m",
        "options": {
            "num_ctx": CONTEXT_SIZE,
            "num_predict": max_tokens,
            "temperature": temperature,
        }
    }

    response = _request("/api/chat", payload)

    answer = response.get("message", {}).get("content", "")

    if not answer or not answer.strip():
        raise AIProviderError(
            "The AI model returned an empty response."
        )

    elapsed = time.perf_counter() - start

    logger.info(
        "AI model=%s duration=%.2fs tokens=%s completion=%s",
        model,
        elapsed,
        response.get("eval_count", 0),
        response.get("done_reason", "unknown")
    )

    actual_model = response.get("model") or model

    MODELS_USED.set(
        MODELS_USED.get() + (actual_model,)
    )

    return answer.strip()


def generate_response(
    messages,
    temperature=0.2,
    max_tokens=1024,
    model=None,
    think=False,
    allow_fallback=True
):

    if not messages:
        raise ValueError("Messages cannot be empty.")

    selected_model = model or AI_MODEL

    with MODEL_LOCK:

        try:
            return _generate(
                messages,
                selected_model,
                temperature,
                max_tokens,
                think
            )

        except AIProviderError:

            if (
                not allow_fallback
                or selected_model == FALLBACK_MODEL
            ):
                raise

            logger.warning(
                "Model %s failed. Switching to %s.",
                selected_model,
                FALLBACK_MODEL
            )

            return _generate(
                messages,
                FALLBACK_MODEL,
                temperature,
                max_tokens,
                False
            )


def provider_status():

    try:

        available_models = _available_models()

        return {
            "provider": "Ollama",
            "model": AI_MODEL,
            "status": (
                "online"
                if AI_MODEL in available_models
                else "model_unavailable"
            ),
            "available_models": available_models,
            "advanced_model": ADVANCED_MODEL,
            "advanced_available": (
                ADVANCED_MODEL in available_models
            ),
            "fallback_model": FALLBACK_MODEL,
            "context_size": CONTEXT_SIZE,
        }

    except AIProviderError:

        return {
            "provider": "Ollama",
            "model": AI_MODEL,
            "status": "offline",
            "available_models": [],
            "advanced_model": ADVANCED_MODEL,
            "advanced_available": False,
            "fallback_model": FALLBACK_MODEL,
            "context_size": CONTEXT_SIZE,
        }


# ---------------------------------------------------------
# ADAPTIVE MODEL MEMORY MANAGEMENT
# ---------------------------------------------------------

import psutil
from functools import wraps

MIN_AVAILABLE_MEMORY_BYTES = 1024 ** 3


def release_model_under_pressure(model):

    try:

        available = psutil.virtual_memory().available

        if available >= MIN_AVAILABLE_MEMORY_BYTES:
            return False

        managed_models = {
            AI_MODEL,
            ADVANCED_MODEL,
            FALLBACK_MODEL
        }

        if model not in managed_models:
            return False

        _request(
            "/api/generate",
            {
                "model": model,
                "keep_alive": 0
            },
            timeout=30
        )

        logger.info(
            "Released model %s under memory pressure. "
            "Available memory before release: %.2f GiB",
            model,
            available / 1024 ** 3
        )

        return True

    except Exception as error:

        logger.warning(
            "Adaptive memory cleanup skipped: %s",
            error
        )

        return False


_memory_managed_generate = _generate


@wraps(_memory_managed_generate)
def _generate(
    messages,
    model,
    temperature,
    max_tokens,
    think=False
):

    try:

        return _memory_managed_generate(
            messages,
            model,
            temperature,
            max_tokens,
            think
        )

    finally:

        release_model_under_pressure(model)
