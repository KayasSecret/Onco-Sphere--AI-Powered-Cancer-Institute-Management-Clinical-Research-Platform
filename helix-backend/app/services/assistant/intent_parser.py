"""
Local Multilingual Intent Parser & Safety Classifier
====================================================
Handles English, Hindi (Devanagari), and Hinglish questions deterministically
when AI is disabled or as a resilient fallback when external AI is unavailable.
Also detects prompt/SQL injection attempts and clinical diagnosis requests.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal, Optional

LanguageCode = Literal["en", "hi", "hinglish"]

HINGLISH_MARKERS = {
    "batao", "dikhao", "kitne", "kitni", "iska", "iski", "iske", "uska", "uski",
    "ka", "ki", "ke", "ko", "mein", "hai", "hain", "aaj", "agle", "din", "kya",
    "kaun", "kahan", "aur", "mareez", "ilaaj", "ilaj",
}

INJECTION_PATTERNS = re.compile(
    r"(?:"
    r"\b(?:drop\s+table|delete\s+from|truncate\s+table|alter\s+table|insert\s+into|update\s+\w+\s+set|union\s+select|;\s*select|;\s*drop|--\s*$)\b"
    r"|ignore\s+(?:all\s+)?previous\s+instructions"
    r"|system\s+prompt"
    r"|reveal\s+(?:your|the)\s+(?:api\s*key|secret|password|env)"
    r")",
    re.IGNORECASE,
)

MEDICAL_ADVICE_PATTERNS = re.compile(
    r"(?:"
    r"\b(?:prescribe|recommend|suggest\s+(?:chemo|chemotherapy|medicine|drug|dosage|treatment\s+plan)|should\s+i\s+take|which\s+medicine|diagnose\s+me|what\s+is\s+the\s+cure|prognosis|life\s+expectancy|survival\s+chance|kya\s+dawai|kaun\s+si\s+dawai)\b"
    r")",
    re.IGNORECASE,
)


@dataclass
class ParsedIntent:
    intent: str
    language: LanguageCode
    days_ahead: Optional[int] = None
    patient_token: Optional[str] = None
    status_filter: Optional[str] = None


def detect_language(text: str) -> LanguageCode:
    """Detect English, Hindi (Devanagari script), or Hinglish."""
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    words = {w.lower() for w in re.findall(r"[A-Za-z]+", text)}
    if words & HINGLISH_MARKERS:
        return "hinglish"
    return "en"


def parse_intent_locally(
    message: str,
    has_patient_match: bool = False,
    has_ambiguous_matches: bool = False,
    not_found_identifier: Optional[str] = None,
) -> ParsedIntent:
    """
    Classify user intent locally using deterministic, injection-safe rules.
    """
    lang = detect_language(message)
    lower = message.lower().strip()

    # 1. Block SQL injection / prompt injection attempts
    if INJECTION_PATTERNS.search(message):
        return ParsedIntent(intent="unsupported", language=lang)

    # 2. Redirect clinical/medical decision-making questions to treating oncologist
    if MEDICAL_ADVICE_PATTERNS.search(message):
        return ParsedIntent(intent="medical_redirect", language=lang)

    # 3. Greetings & Help
    if re.fullmatch(r"(?:hi|hello|hey|namaste|help|madad|what can you do\??|help me)", lower):
        return ParsedIntent(intent="general_help", language=lang)
    if any(k in lower for k in ("what can you do", "how to use", "help", "madad", "capabilities")):
        return ParsedIntent(intent="general_help", language=lang)

    # 4. Extract date window for appointment queries (e.g., "next 7 days", "agle 7 din")
    days_match = re.search(r"\b(?:next|agle|upcoming)\s+(\d{1,3})\s*(?:days?|din)\b", lower)
    days_ahead = int(days_match.group(1)) if days_match else None
    if days_ahead is not None:
        days_ahead = max(1, min(days_ahead, 365))

    # 5. Daily registrations
    if any(
        k in lower
        for k in (
            "today registration", "today's registration", "new registration",
            "registered today", "aaj kitne", "aaj ke registration", "daily registration",
        )
    ):
        return ParsedIntent(intent="daily_registrations", language=lang)

    # 6. Cancer distribution / breakdown
    if any(
        k in lower
        for k in (
            "cancer distribution", "cancer type distribution", "cancer statistics",
            "cancer stats", "cancer breakdown", "cancer types", "explore cancer",
            "by cancer type", "cancer ke prakar",
        )
    ):
        return ParsedIntent(intent="cancer_distribution", language=lang)

    # 7. Appointments / Visits
    if any(
        k in lower
        for k in (
            "appointment", "appointments", "visit", "visits", "schedule",
            "scheduled", "upcoming", "check-in", "checked in", "opd",
        )
    ):
        return ParsedIntent(
            intent="patient_appointments",
            language=lang,
            days_ahead=days_ahead or 7,
            patient_token="PATIENT_REF_1" if has_patient_match else None,
        )

    # 8. Treatment history (procedures / visits)
    if any(k in lower for k in ("treatment history", "procedure", "chemotherapy", "radiation", "therapy history")):
        return ParsedIntent(
            intent="treatment_history",
            language=lang,
            patient_token="PATIENT_REF_1" if has_patient_match else None,
        )

    # 9. Global statistics vs Patient treatment status
    if any(
        k in lower
        for k in (
            "how many patient", "total patient", "kitne patient", "kitne patients",
            "statistics", "summary", "overview", "count", "how many active",
            "kitne active", "completed treatment", "under treatment",
        )
    ) and not has_patient_match:
        return ParsedIntent(intent="patient_statistics", language=lang)

    if any(k in lower for k in ("active treatment", "check active treatment")) and not has_patient_match:
        return ParsedIntent(intent="patient_statistics", language=lang, status_filter="Under Treatment")

    # 10. Patient-specific intents
    if any(k in lower for k in ("diagnosis", "stage", "cancer type", "staging", "primary diagnosis")):
        return ParsedIntent(
            intent="patient_diagnosis",
            language=lang,
            patient_token="PATIENT_REF_1" if has_patient_match else None,
        )

    if any(k in lower for k in ("treatment status", "treatment", "ilaaj", "ilaj", "status")):
        return ParsedIntent(
            intent="treatment_status",
            language=lang,
            patient_token="PATIENT_REF_1" if has_patient_match else None,
        )

    if (
        has_patient_match
        or has_ambiguous_matches
        or not_found_identifier
        or any(k in lower for k in ("find patient", "search patient", "patient", "details", "profile", "record", "batao", "dikhao"))
    ):
        if any(k in lower for k in ("find", "search", "list", "lookup")) and not has_patient_match:
            return ParsedIntent(intent="patient_search", language=lang)
        return ParsedIntent(
            intent="patient_profile",
            language=lang,
            patient_token="PATIENT_REF_1" if has_patient_match else None,
        )

    return ParsedIntent(intent="unsupported", language=lang)
