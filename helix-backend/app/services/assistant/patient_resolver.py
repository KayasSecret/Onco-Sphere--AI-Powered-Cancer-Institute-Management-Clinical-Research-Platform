"""
Local Patient Identifier Resolver & PII Sanitizer
=================================================
Resolves patient references (patient_code, numeric ID, or name) locally inside
FastAPI using parameterized SQLAlchemy SELECT queries, and replaces any
identifying strings (patient names, codes, phones, emails) with opaque tokens
(e.g., PATIENT_REF_1) before any optional external LLM call.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.patient import Patient

PATIENT_CODE_PATTERN = re.compile(r"\b(?:ICSR-\d{1,8}|P\d{2,6}|HLX-\d{1,8})\b", re.IGNORECASE)
EXPLICIT_ID_PATTERN = re.compile(r"\b(?:patient\s*id|id)\s*[:#]?\s*(\d{1,7})\b", re.IGNORECASE)
EMAIL_PATTERN = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_PATTERN = re.compile(r"\b(?:\+?\d{1,3}[-.\s]?)?\d{10}\b")
DATE_PATTERN = re.compile(r"\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b")

# Common stop-words across English, Hindi, and Hinglish that are NOT patient names
STOP_WORDS = {
    "show", "me", "the", "of", "for", "and", "or", "with", "about", "find", "search",
    "get", "tell", "give", "check", "view", "list", "all", "patient", "patients",
    "record", "records", "profile", "details", "detail", "info", "information",
    "diagnosis", "stage", "cancer", "treatment", "status", "history", "active",
    "appointment", "appointments", "visit", "visits", "upcoming", "next", "today",
    "total", "count", "how", "many", "statistics", "stats", "distribution",
    "registrations", "registered", "ki", "ka", "ke", "ko", "mein", "me", "hai",
    "hain", "batao", "dikhao", "kya", "kitne", "kitni", "iska", "iski", "iske",
    "uska", "uski", "aur", "par", "se", "aaj", "agle", "din", "days", "week",
    "month", "hello", "hi", "hey", "help", "please", "onco", "sphere", "doctor",
    "dr", "mr", "mrs", "ms", "smt", "shri", "completed", "pending", "scheduled",
    "in", "on", "to", "from", "by", "is", "are", "was", "were", "who", "what",
    "which", "current", "currently", "protocol", "summary", "report",
}


@dataclass
class PatientResolutionResult:
    """Result of resolving patient identifiers from a question + optional context."""
    sanitized_question: str
    token_to_patient_id: Dict[str, int] = field(default_factory=dict)
    matched_patient: Optional[Patient] = None
    ambiguous_matches: List[Patient] = field(default_factory=list)
    search_query_term: Optional[str] = None
    explicit_lookup_requested: bool = False
    not_found_identifier: Optional[str] = None


def _extract_candidate_name_phrases(message: str) -> List[str]:
    """
    Extract plausible person-name phrases (1-3 tokens) after stripping known
    medical/query stop-words and patient codes.
    """
    cleaned = PATIENT_CODE_PATTERN.sub(" ", message)
    cleaned = EMAIL_PATTERN.sub(" ", cleaned)
    cleaned = PHONE_PATTERN.sub(" ", cleaned)
    tokens = re.findall(r"[A-Za-z]{2,}", cleaned)

    # Collect contiguous sequences of non-stopword tokens
    phrases: List[str] = []
    current: List[str] = []
    for tok in tokens:
        if tok.lower() in STOP_WORDS:
            if current:
                phrases.append(" ".join(current))
                current = []
        else:
            current.append(tok)
    if current:
        phrases.append(" ".join(current))

    # Prioritize multi-word phrases first, then single words >= 3 chars
    ordered = sorted(
        {p for p in phrases if len(p) >= 3},
        key=lambda s: (-len(s.split()), -len(s)),
    )
    return ordered[:4]


def _sanitize_text_for_llm(
    message: str,
    matched_patients: List[Patient],
    token_map: Dict[str, int],
) -> str:
    """
    Replace all patient identifiers, codes, names, emails, and phones with
    opaque tokens so zero PHI/PII is ever transmitted to an external AI model.
    """
    sanitized = EMAIL_PATTERN.sub("[REDACTED_EMAIL]", message)
    sanitized = PHONE_PATTERN.sub("[REDACTED_PHONE]", sanitized)

    for idx, patient in enumerate(matched_patients, start=1):
        token = f"PATIENT_REF_{idx}"
        token_map[token] = patient.id
        if patient.patient_code:
            sanitized = re.sub(
                re.escape(patient.patient_code),
                token,
                sanitized,
                flags=re.IGNORECASE,
            )
        if patient.full_name:
            # Replace full name first, then individual name parts >= 3 chars
            sanitized = re.sub(
                re.escape(patient.full_name),
                token,
                sanitized,
                flags=re.IGNORECASE,
            )
            for part in patient.full_name.split():
                if len(part) >= 3 and part.lower() not in STOP_WORDS:
                    sanitized = re.sub(
                        r"\b" + re.escape(part) + r"\b",
                        token,
                        sanitized,
                        flags=re.IGNORECASE,
                    )

    # Scrub any remaining unrecognized codes/numeric IDs, dates, and unmatched name phrases
    sanitized = PATIENT_CODE_PATTERN.sub("PATIENT_REF_UNKNOWN", sanitized)
    sanitized = EXPLICIT_ID_PATTERN.sub("PATIENT_REF_UNKNOWN", sanitized)
    sanitized = DATE_PATTERN.sub("[REDACTED_DATE]", sanitized)
    if not matched_patients:
        for phrase in _extract_candidate_name_phrases(message):
            sanitized = re.sub(
                r"\b" + re.escape(phrase) + r"\b",
                "PATIENT_REF_UNKNOWN",
                sanitized,
                flags=re.IGNORECASE,
            )
    return sanitized


def resolve_patient_context(
    db: Session,
    message: str,
    context_patient_id: Optional[int] = None,
) -> PatientResolutionResult:
    """
    Locally resolve patient references in `message` or fallback to `context_patient_id`
    (only when the question uses follow-up pronouns or does not specify another patient).
    """
    token_map: Dict[str, int] = {}

    # 1. Check explicit patient code (e.g., ICSR-00001, P001)
    code_matches = PATIENT_CODE_PATTERN.findall(message)
    if code_matches:
        code_raw = code_matches[0].strip()
        # Normalize P001 -> also check ICSR-00001 suffix if P-prefixed shorthand is used
        candidates = (
            db.query(Patient)
            .filter(func.lower(Patient.patient_code) == code_raw.lower())
            .limit(10)
            .all()
        )
        if not candidates and re.fullmatch(r"P(\d+)", code_raw, re.IGNORECASE):
            num = int(re.findall(r"\d+", code_raw)[0])
            icsr_guess = f"ICSR-{num:05d}"
            candidates = (
                db.query(Patient)
                .filter(
                    or_(
                        func.lower(Patient.patient_code) == icsr_guess.lower(),
                        Patient.id == num,
                    )
                )
                .limit(10)
                .all()
            )
        if len(candidates) == 1:
            sanitized = _sanitize_text_for_llm(message, candidates, token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                matched_patient=candidates[0],
                explicit_lookup_requested=True,
            )
        if len(candidates) > 1:
            sanitized = _sanitize_text_for_llm(message, candidates, token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                ambiguous_matches=candidates,
                explicit_lookup_requested=True,
            )
        return PatientResolutionResult(
            sanitized_question=_sanitize_text_for_llm(message, [], token_map),
            explicit_lookup_requested=True,
            not_found_identifier=code_raw,
        )

    # 2. Check explicit numeric "patient id 12"
    id_match = EXPLICIT_ID_PATTERN.search(message)
    if id_match:
        pid = int(id_match.group(1))
        patient = db.query(Patient).filter(Patient.id == pid).first()
        if patient:
            sanitized = _sanitize_text_for_llm(message, [patient], token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                matched_patient=patient,
                explicit_lookup_requested=True,
            )
        return PatientResolutionResult(
            sanitized_question=_sanitize_text_for_llm(message, [], token_map),
            explicit_lookup_requested=True,
            not_found_identifier=f"ID {pid}",
        )

    # 3. Check candidate patient name phrases locally against MySQL `patients`
    phrases = _extract_candidate_name_phrases(message)
    for phrase in phrases:
        exact_matches = (
            db.query(Patient)
            .filter(func.lower(Patient.full_name) == phrase.lower())
            .limit(10)
            .all()
        )
        if len(exact_matches) == 1:
            sanitized = _sanitize_text_for_llm(message, exact_matches, token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                matched_patient=exact_matches[0],
                search_query_term=phrase,
                explicit_lookup_requested=True,
            )
        if len(exact_matches) > 1:
            sanitized = _sanitize_text_for_llm(message, exact_matches, token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                ambiguous_matches=exact_matches,
                search_query_term=phrase,
                explicit_lookup_requested=True,
            )

        partial_matches = (
            db.query(Patient)
            .filter(Patient.full_name.ilike(f"%{phrase}%"))
            .order_by(Patient.full_name.asc())
            .limit(10)
            .all()
        )
        if len(partial_matches) == 1:
            sanitized = _sanitize_text_for_llm(message, partial_matches, token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                matched_patient=partial_matches[0],
                search_query_term=phrase,
                explicit_lookup_requested=True,
            )
        if len(partial_matches) > 1:
            sanitized = _sanitize_text_for_llm(message, partial_matches, token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                ambiguous_matches=partial_matches,
                search_query_term=phrase,
                explicit_lookup_requested=True,
            )

    # 4. If user asked about a specific patient ("patient details batao", "uska status")
    # and passed context_patient_id, re-verify that patient exists in DB
    if context_patient_id is not None:
        ctx_patient = db.query(Patient).filter(Patient.id == context_patient_id).first()
        if ctx_patient:
            token_map["PATIENT_REF_1"] = ctx_patient.id
            sanitized = _sanitize_text_for_llm(message, [ctx_patient], token_map)
            return PatientResolutionResult(
                sanitized_question=sanitized,
                token_to_patient_id=token_map,
                matched_patient=ctx_patient,
                search_query_term=phrases[0] if phrases else None,
            )

    return PatientResolutionResult(
        sanitized_question=_sanitize_text_for_llm(message, [], token_map),
        search_query_term=phrases[0] if phrases else None,
        explicit_lookup_requested=bool(phrases),
        not_found_identifier=phrases[0] if phrases else None,
    )
