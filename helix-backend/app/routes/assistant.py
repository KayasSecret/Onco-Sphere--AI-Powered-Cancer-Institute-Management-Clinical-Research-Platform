"""
Onco Assistant API Router
=========================
Endpoints:
  GET  /api/v1/assistant/status  — Real-time backend, DB & AI provider status
  POST /api/v1/assistant/chat    — Natural-language patient record retrieval

Security & Privacy:
  - Enforces JWT auth + explicit `patient:read` permission (denies STUDENT/interns by default).
  - Enforces per-user sliding-window rate limiting.
  - Logs only minimal audit metadata (user_id, intent, success, patient_ref_id).
    Never logs user prompts, patient names, or medical details.
"""
from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Deque, Dict

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config.settings import settings
from app.database.db import get_db
from app.middleware.auth import require_permissions
from app.models.user import User
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    AssistantStatusResponse,
    PatientCandidate,
)
from app.services.assistant import (
    ai_provider,
    intent_parser,
    patient_query_service,
    patient_resolver,
    response_formatter,
)

logger = logging.getLogger("onco_sphere.assistant.audit")

router = APIRouter(prefix="/assistant", tags=["Onco Assistant"])

# Lightweight in-memory per-user sliding-window rate limiter (60s window)
_RATE_WINDOW_SECONDS = 60.0
_user_request_timestamps: Dict[int, Deque[float]] = defaultdict(deque)


def _enforce_rate_limit(user_id: int) -> None:
    now = time.monotonic()
    limit = max(5, settings.ONCO_ASSISTANT_RATE_LIMIT_PER_MIN)
    bucket = _user_request_timestamps[user_id]
    while bucket and (now - bucket[0]) > _RATE_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many Onco Assistant requests. Please wait a moment and try again.",
        )
    bucket.append(now)


@router.get("/status", response_model=AssistantStatusResponse)
def get_assistant_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permissions(["assistant:use", "patient:read"])),
):
    """Return real backend, database connectivity, and AI configuration state."""
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    return AssistantStatusResponse(
        online=db_ok,
        database_connected=db_ok,
        llm_enabled=bool(settings.ONCO_ASSISTANT_LLM_ENABLED and settings.OPENAI_API_KEY),
        model=settings.OPENAI_MODEL,
        rate_limit_per_min=settings.ONCO_ASSISTANT_RATE_LIMIT_PER_MIN,
    )


@router.post("/chat", response_model=AssistantChatResponse)
async def chat_with_assistant(
    payload: AssistantChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permissions(["assistant:use", "patient:read"])),
):
    """
    Process a natural-language question against authorized MySQL patient records.
    """
    _enforce_rate_limit(current_user.id)
    now_utc = datetime.now(timezone.utc)

    try:
        # 1. Local patient identifier resolution + PII/PHI sanitization
        resolution = patient_resolver.resolve_patient_context(
            db=db,
            message=payload.message,
            context_patient_id=payload.context_patient_id,
        )

        # 2. Intent classification (AI if explicitly enabled, otherwise local parser)
        ai_mode = "local_fallback"
        parsed = None
        if settings.ONCO_ASSISTANT_LLM_ENABLED and settings.OPENAI_API_KEY:
            parsed = await ai_provider.classify_intent_with_ai(
                sanitized_question=resolution.sanitized_question,
                original_message_for_lang=payload.message,
            )
            if parsed is not None:
                ai_mode = f"openai:{settings.OPENAI_MODEL}"

        if parsed is None:
            parsed = intent_parser.parse_intent_locally(
                message=payload.message,
                has_patient_match=resolution.matched_patient is not None,
                has_ambiguous_matches=len(resolution.ambiguous_matches) > 1,
                not_found_identifier=resolution.not_found_identifier,
            )

        lang = parsed.language
        intent = parsed.intent

        # 3. Non-database conversational / safety intents
        if intent == "medical_redirect":
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s success=True", current_user.id, intent)
            return AssistantChatResponse(
                answer=response_formatter.format_medical_redirect(lang),
                intent="medical_redirect",
                retrieved_at=now_utc,
                patient_context_id=resolution.matched_patient.id if resolution.matched_patient else None,
                patient_context_label=(
                    f"{resolution.matched_patient.full_name} ({resolution.matched_patient.patient_code})"
                    if resolution.matched_patient
                    else None
                ),
                ai_mode=ai_mode,
            )

        if intent == "general_help":
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s success=True", current_user.id, intent)
            return AssistantChatResponse(
                answer=response_formatter.format_help(lang),
                intent="general_help",
                retrieved_at=now_utc,
                ai_mode=ai_mode,
            )

        if intent == "unsupported":
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s success=True", current_user.id, intent)
            return AssistantChatResponse(
                answer=response_formatter.format_unsupported(lang),
                intent="unsupported",
                retrieved_at=now_utc,
                ai_mode=ai_mode,
            )

        # 4. Handle ambiguous patient matches (never silently pick an arbitrary patient)
        if len(resolution.ambiguous_matches) > 1 and intent in {
            "patient_profile",
            "patient_diagnosis",
            "treatment_status",
            "treatment_history",
            "patient_appointments",
            "patient_search",
        }:
            candidates = [
                PatientCandidate(
                    id=p.id,
                    patient_code=p.patient_code,
                    full_name=p.full_name,
                    cancer_type_site=p.cancer_type_site,
                    treatment_status=p.treatment_status.value if p.treatment_status else None,
                )
                for p in resolution.ambiguous_matches
            ]
            answer = response_formatter.format_disambiguation(
                [c.model_dump() for c in candidates], lang
            )
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=patient_search ambiguous=%d success=True", current_user.id, len(candidates))
            return AssistantChatResponse(
                answer=answer,
                intent="patient_search",
                retrieved_at=now_utc,
                candidates=candidates,
                ai_mode=ai_mode,
            )

        # 5. Execute whitelisted SELECT-only query for the validated intent
        if intent == "patient_statistics":
            stats = patient_query_service.get_patient_statistics(db)
            answer = response_formatter.format_statistics(stats, lang, focus="all")
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s success=True", current_user.id, intent)
            return AssistantChatResponse(answer=answer, intent="patient_statistics", retrieved_at=now_utc, ai_mode=ai_mode)

        if intent == "daily_registrations":
            stats = patient_query_service.get_patient_statistics(db)
            answer = response_formatter.format_statistics(stats, lang, focus="daily")
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s success=True", current_user.id, intent)
            return AssistantChatResponse(answer=answer, intent="daily_registrations", retrieved_at=now_utc, ai_mode=ai_mode)

        if intent == "cancer_distribution":
            dist = patient_query_service.get_cancer_type_distribution(db)
            answer = response_formatter.format_cancer_distribution(dist, lang)
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s success=True", current_user.id, intent)
            return AssistantChatResponse(answer=answer, intent="cancer_distribution", retrieved_at=now_utc, ai_mode=ai_mode)

        if intent == "patient_appointments":
            pid = resolution.matched_patient.id if resolution.matched_patient else None
            if pid is None and resolution.not_found_identifier:
                answer = response_formatter.format_not_found(resolution.not_found_identifier, lang)
            else:
                appt_data = patient_query_service.get_patient_appointments(
                    db, patient_id=pid, days_ahead=parsed.days_ahead or 7
                )
                answer = response_formatter.format_appointments(appt_data, lang)
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s patient_ref=%s success=True", current_user.id, intent, pid)
            return AssistantChatResponse(
                answer=answer,
                intent="patient_appointments",
                retrieved_at=now_utc,
                patient_context_id=pid,
                patient_context_label=(
                    f"{resolution.matched_patient.full_name} ({resolution.matched_patient.patient_code})"
                    if resolution.matched_patient
                    else None
                ),
                ai_mode=ai_mode,
            )

        if intent == "patient_search" and resolution.matched_patient is None:
            matches = patient_query_service.search_patients(db, term=resolution.search_query_term, limit=10)
            if not matches:
                answer = response_formatter.format_not_found(resolution.search_query_term, lang)
                return AssistantChatResponse(answer=answer, intent="patient_search", retrieved_at=now_utc, ai_mode=ai_mode)
            if len(matches) == 1:
                p = matches[0]
                answer = response_formatter.format_patient_profile(p, lang, focus="profile")
                return AssistantChatResponse(
                    answer=answer,
                    intent="patient_profile",
                    retrieved_at=now_utc,
                    patient_context_id=p["id"],
                    patient_context_label=f"{p['full_name']} ({p['patient_code']})",
                    ai_mode=ai_mode,
                )
            candidates = [
                PatientCandidate(
                    id=m["id"],
                    patient_code=m["patient_code"],
                    full_name=m["full_name"],
                    cancer_type_site=m.get("cancer_type_site"),
                    treatment_status=m.get("treatment_status"),
                )
                for m in matches
            ]
            answer = response_formatter.format_disambiguation(matches, lang)
            return AssistantChatResponse(
                answer=answer,
                intent="patient_search",
                retrieved_at=now_utc,
                candidates=candidates,
                ai_mode=ai_mode,
            )

        # Patient-specific intents (`patient_profile`, `patient_diagnosis`, `treatment_status`, `treatment_history`)
        if resolution.matched_patient is None:
            answer = response_formatter.format_not_found(resolution.not_found_identifier, lang)
            logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s found=False", current_user.id, intent)
            return AssistantChatResponse(
                answer=answer,
                intent=intent,
                retrieved_at=now_utc,
                ai_mode=ai_mode,
            )

        pid = resolution.matched_patient.id
        ctx_label = f"{resolution.matched_patient.full_name} ({resolution.matched_patient.patient_code})"

        if intent == "treatment_history":
            hist = patient_query_service.get_patient_treatment_history(db, pid)
            answer = response_formatter.format_treatment_history(hist, lang) if hist else response_formatter.format_not_found(None, lang)
        elif intent == "patient_diagnosis":
            prof = patient_query_service.get_patient_diagnosis(db, pid)
            answer = response_formatter.format_patient_profile(prof, lang, focus="diagnosis") if prof else response_formatter.format_not_found(None, lang)
        elif intent == "treatment_status":
            prof = patient_query_service.get_patient_treatment_status(db, pid)
            answer = response_formatter.format_patient_profile(prof, lang, focus="treatment_status") if prof else response_formatter.format_not_found(None, lang)
        else:
            prof = patient_query_service.get_patient_profile(db, pid)
            answer = response_formatter.format_patient_profile(prof, lang, focus="profile") if prof else response_formatter.format_not_found(None, lang)

        logger.info("[ASSISTANT_AUDIT] user_id=%d intent=%s patient_ref=%d success=True", current_user.id, intent, pid)
        return AssistantChatResponse(
            answer=answer,
            intent=intent,
            retrieved_at=now_utc,
            patient_context_id=pid,
            patient_context_label=ctx_label,
            ai_mode=ai_mode,
        )

    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        logger.error("[ASSISTANT_DB_ERROR] user_id=%d error_type=%s", current_user.id, type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to retrieve patient records at the moment. Please try again.",
        )
    except Exception as exc:  # noqa: BLE001
        logger.error("[ASSISTANT_ERROR] user_id=%d error_type=%s", current_user.id, type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred while processing your request.",
        )
