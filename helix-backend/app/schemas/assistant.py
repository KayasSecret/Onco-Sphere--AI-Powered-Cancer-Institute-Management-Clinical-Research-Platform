"""
Pydantic v2 request & response schemas for the Onco Assistant API.
"""
from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


SupportedIntent = Literal[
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
]


class PatientCandidate(BaseModel):
    """Minimal safe patient reference returned for disambiguation only (no contact PII)."""
    id: int
    patient_code: str
    full_name: str
    cancer_type_site: Optional[str] = None
    treatment_status: Optional[str] = None


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=600, description="User natural-language question")
    context_patient_id: Optional[int] = Field(default=None, gt=0, description="Optional selected patient ID for follow-up questions")

    @field_validator("message")
    @classmethod
    def validate_non_blank_message(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Message cannot be empty.")
        return cleaned


class AssistantChatResponse(BaseModel):
    success: bool = True
    answer: str
    intent: SupportedIntent
    retrieved_at: datetime
    patient_context_id: Optional[int] = None
    patient_context_label: Optional[str] = None
    candidates: List[PatientCandidate] = Field(default_factory=list)
    data_source: str = "Onco Sphere MySQL Database"
    ai_mode: str = "local_fallback"


class AssistantStatusResponse(BaseModel):
    online: bool
    database_connected: bool
    llm_enabled: bool
    model: str
    rate_limit_per_min: int
