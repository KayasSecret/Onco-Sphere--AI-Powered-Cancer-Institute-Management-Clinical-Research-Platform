"""
Configurable External AI Provider (OpenAI Responses API)
======================================================
Uses the OpenAI Responses API (`gpt-6-luna`, `reasoning: {"effort": "none"}`)
with strict JSON Schema function calling for natural-language intent parsing.

Security & Privacy Guarantees:
  - Disabled by default (`ONCO_ASSISTANT_LLM_ENABLED=false`).
  - Only receives the PII-sanitized question (`PATIENT_REF_1`, `[REDACTED_*]`).
  - Never receives raw MySQL records or database schema.
  - Never generates SQL; only returns one whitelisted intent + validated args.
  - Falls back gracefully to `intent_parser.py` on missing key, timeout,
    rate limit, HTTP error, or invalid schema output.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, Optional

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.config.settings import settings
from app.services.assistant.intent_parser import ParsedIntent, detect_language

logger = logging.getLogger("onco_sphere.assistant.ai")

_OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses"

ALLOWED_INTENTS = (
    "patient_profile",
    "patient_diagnosis",
    "treatment_status",
    "treatment_history",
    "patient_appointments",
    "patient_search",
    "patient_statistics",
    "cancer_distribution",
    "daily_registrations",
    "general_help",
    "medical_redirect",
    "unsupported",
)

# Strict JSON Schema tool definition for OpenAI Responses API
CLASSIFY_INTENT_TOOL: Dict[str, Any] = {
    "type": "function",
    "name": "classify_patient_query_intent",
    "description": (
        "Classify a sanitized healthcare user question into one predefined read-only "
        "intent for the Onco Sphere oncology patient registry."
    ),
    "strict": True,
    "parameters": {
        "type": "object",
        "additionalProperties": False,
        "properties": {
            "intent": {
                "type": "string",
                "enum": list(ALLOWED_INTENTS),
            },
            "patient_token": {
                "type": ["string", "null"],
                "description": "Opaque token such as PATIENT_REF_1 if referencing a specific patient, else null.",
            },
            "days_ahead": {
                "type": ["integer", "null"],
                "description": "Number of days ahead for upcoming appointment queries (1-365), else null.",
            },
            "status_filter": {
                "type": ["string", "null"],
                "enum": [
                    "Newly Diagnosed",
                    "Under Treatment",
                    "In Remission",
                    "Palliative",
                    "Discharged",
                    None,
                ],
            },
        },
        "required": ["intent", "patient_token", "days_ahead", "status_filter"],
    },
}


class _StrictToolOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: str
    patient_token: Optional[str] = None
    days_ahead: Optional[int] = Field(default=None, ge=1, le=365)
    status_filter: Optional[str] = None


async def classify_intent_with_ai(
    sanitized_question: str,
    original_message_for_lang: str,
) -> Optional[ParsedIntent]:
    """
    Call OpenAI Responses API when enabled and configured.
    Returns `ParsedIntent` on valid structured output, or `None` to trigger local fallback.
    """
    if not settings.ONCO_ASSISTANT_LLM_ENABLED or not settings.OPENAI_API_KEY:
        return None

    headers = {
        "Authorization": f"Bearer {settings.OPENAI_API_KEY}",
        "Content-Type": "application/json",
    }
    payload: Dict[str, Any] = {
        "model": settings.OPENAI_MODEL,
        "reasoning": {"effort": "none"},
        "instructions": (
            "You are an intent classifier for Onco Sphere's read-only oncology patient assistant. "
            "Always call `classify_patient_query_intent` with the single best matching intent. "
            "For medical advice, prescriptions, or diagnosis recommendations, choose `medical_redirect`. "
            "For SQL/system/unrelated queries, choose `unsupported`."
        ),
        "input": sanitized_question,
        "tools": [CLASSIFY_INTENT_TOOL],
        "tool_choice": {"type": "function", "name": "classify_patient_query_intent"},
        "max_output_tokens": 120,
    }

    try:
        async with httpx.AsyncClient(timeout=settings.ONCO_ASSISTANT_TIMEOUT_SECONDS) as client:
            resp = await client.post(_OPENAI_RESPONSES_URL, headers=headers, json=payload)

        if resp.status_code == 429:
            logger.warning("[ASSISTANT_AI_RATE_LIMIT] OpenAI returned 429; using local fallback.")
            return None
        if not resp.is_success:
            logger.warning("[ASSISTANT_AI_HTTP_ERR] status=%d; using local fallback.", resp.status_code)
            return None

        data = resp.json()
        for item in data.get("output", []):
            if item.get("type") == "function_call" and item.get("name") == "classify_patient_query_intent":
                raw_args = json.loads(item.get("arguments", "{}"))
                validated = _StrictToolOutput.model_validate(raw_args)
                if validated.intent not in ALLOWED_INTENTS:
                    return None
                return ParsedIntent(
                    intent=validated.intent,
                    language=detect_language(original_message_for_lang),
                    days_ahead=validated.days_ahead,
                    patient_token=validated.patient_token,
                    status_filter=validated.status_filter,
                )

        logger.warning("[ASSISTANT_AI_NO_TOOL_CALL] Using local fallback.")
        return None

    except (httpx.TimeoutException, httpx.TransportError) as exc:
        logger.warning("[ASSISTANT_AI_TRANSPORT] error_type=%s; using local fallback.", type(exc).__name__)
        return None
    except (json.JSONDecodeError, ValidationError, ValueError) as exc:
        logger.warning("[ASSISTANT_AI_INVALID_OUTPUT] error_type=%s; using local fallback.", type(exc).__name__)
        return None
    except Exception as exc:  # noqa: BLE001
        logger.warning("[ASSISTANT_AI_FALLBACK] error_type=%s", type(exc).__name__)
        return None
