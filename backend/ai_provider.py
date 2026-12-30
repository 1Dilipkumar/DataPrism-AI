
"""Local AI provider for DataPrism AI."""

import os
from functools import lru_cache

from openai import OpenAI, OpenAIError


AI_MODEL = os.getenv(
    "ECLIPSE_AI_MODEL",
    "qwen2.5:3b"
)

AI_BASE_URL = "http://127.0.0.1:11434/v1"


class AIProviderError(Exception):
    """Raised when the AI provider cannot complete a request."""
    pass


@lru_cache(maxsize=1)
def get_client():

    return OpenAI(
        base_url=AI_BASE_URL,
        api_key="ollama",
        timeout=120.0,
        max_retries=1,
    )


def generate_response(
    messages,
    temperature=0.2,
    max_tokens=1024,
):

    if not messages:
        raise ValueError("Messages cannot be empty.")

    try:

        response = get_client().chat.completions.create(
            model=AI_MODEL,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
        )

        if not response.choices:
            raise AIProviderError(
                "The AI model returned no response."
            )

        answer = response.choices[0].message.content

        if not answer or not answer.strip():
            raise AIProviderError(
                "The AI model returned an empty response."
            )

        return answer.strip()

    except OpenAIError as error:

        raise AIProviderError(
            "Unable to communicate with the local AI model."
        ) from error


def provider_status():

    try:

        models = get_client().models.list()

        available_models = [
            model.id for model in models.data
        ]

        return {
            "provider": "Ollama",
            "model": AI_MODEL,
            "status": (
                "online"
                if AI_MODEL in available_models
                else "model_unavailable"
            ),
            "available_models": available_models,
        }

    except OpenAIError:

        return {
            "provider": "Ollama",
            "model": AI_MODEL,
            "status": "offline",
            "available_models": [],
        }
