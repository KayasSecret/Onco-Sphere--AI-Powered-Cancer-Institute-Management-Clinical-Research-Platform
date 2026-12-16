"""
Whitelisted Read-Only Patient Query Service (SELECT-only)
=========================================================
Executes strictly parameterized, SELECT-only SQLAlchemy queries against the
existing MySQL models (`Patient`, `Visit`, `VisitTreatment`).
Never exposes contact PII (phone, email, residential address, emergency contact).
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.patient import Patient, TreatmentStatus
from app.models.visit import Visit, VisitTreatment

MAX_SEARCH_RESULTS = 10


def _calculate_age(dob: Optional[date]) -> Optional[int]:
    if not dob:
        return None
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def _serialize_patient_safe(patient: Patient) -> Dict[str, Any]:
    """Return authorized clinical/identity fields only (no contact PII)."""
    return {
        "id": patient.id,
        "patient_code": patient.patient_code,
        "full_name": patient.full_name,
        "age": _calculate_age(patient.date_of_birth),
        "gender": patient.gender,
        "blood_group": patient.blood_group or "Not available",
        "department": patient.department or "Not available",
        "assigned_doctor": patient.assigned_doctor or "Unassigned",
        "primary_diagnosis": patient.primary_diagnosis or "Not available",
        "cancer_type_site": patient.cancer_type_site or "Not available",
        "cancer_category": patient.cancer_category or "Not available",
        "cancer_type": patient.cancer_type or "Not available",
        "cancer_stage": patient.cancer_stage or "Not available",
        "treatment_status": patient.treatment_status.value if patient.treatment_status else "Not available",
        "admission_date": patient.admission_date.isoformat() if patient.admission_date else "Not available",
        "discharge_date": patient.discharge_date.isoformat() if patient.discharge_date else None,
    }


def get_patient_profile(db: Session, patient_id: int) -> Optional[Dict[str, Any]]:
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    return _serialize_patient_safe(patient) if patient else None


def search_patients(db: Session, term: Optional[str] = None, limit: int = MAX_SEARCH_RESULTS) -> List[Dict[str, Any]]:
    safe_limit = min(max(1, limit), MAX_SEARCH_RESULTS)
    query = db.query(Patient)
    if term:
        escaped = term.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like_term = f"%{escaped}%"
        query = query.filter(
            (Patient.full_name.ilike(like_term, escape="\\"))
            | (Patient.patient_code.ilike(like_term, escape="\\"))
        )
    rows = query.order_by(Patient.created_at.desc()).limit(safe_limit).all()
    return [_serialize_patient_safe(p) for p in rows]


def get_patient_diagnosis(db: Session, patient_id: int) -> Optional[Dict[str, Any]]:
    return get_patient_profile(db, patient_id)


def get_patient_treatment_status(db: Session, patient_id: int) -> Optional[Dict[str, Any]]:
    return get_patient_profile(db, patient_id)


def get_patient_treatment_history(db: Session, patient_id: int) -> Optional[Dict[str, Any]]:
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        return None

    # Fetch recent visits + treatments cleanly without N+1 queries
    visit_rows = (
        db.query(Visit)
        .filter(Visit.patient_id == patient_id)
        .order_by(Visit.scheduled_at.desc())
        .limit(10)
        .all()
    )
    visit_ids = [v.id for v in visit_rows]
    treatments = []
    if visit_ids:
        t_rows = (
            db.query(VisitTreatment, Visit.visit_code, Visit.scheduled_at, Visit.department)
            .join(Visit, VisitTreatment.visit_id == Visit.id)
            .filter(VisitTreatment.visit_id.in_(visit_ids))
            .order_by(VisitTreatment.created_at.desc())
            .limit(10)
            .all()
        )
        for tr, vcode, sched, dept in t_rows:
            treatments.append({
                "visit_code": vcode,
                "procedure_type": tr.procedure_type,
                "performed_by": tr.performed_by_name or "Not recorded",
                "department": dept,
                "date": tr.created_at.strftime("%Y-%m-%d") if tr.created_at else (sched.strftime("%Y-%m-%d") if sched else "Not recorded"),
                "notes": tr.notes or "",
            })

    return {
        "patient": _serialize_patient_safe(patient),
        "treatments": treatments,
        "recent_visits_count": len(visit_rows),
    }


def get_patient_appointments(
    db: Session,
    patient_id: Optional[int] = None,
    days_ahead: int = 7,
) -> Dict[str, Any]:
    now = datetime.now()
    end_dt = now + timedelta(days=max(1, min(days_ahead, 365)))

    if patient_id is not None:
        patient = db.query(Patient).filter(Patient.id == patient_id).first()
        if not patient:
            return {"found": False}
        visits = (
            db.query(Visit)
            .filter(Visit.patient_id == patient_id)
            .order_by(Visit.scheduled_at.desc())
            .limit(10)
            .all()
        )
        return {
            "found": True,
            "scope": "patient",
            "patient": _serialize_patient_safe(patient),
            "appointments": [
                {
                    "visit_code": v.visit_code,
                    "visit_type": v.visit_type,
                    "status": v.status,
                    "department": v.department,
                    "doctor_name": v.doctor_name or "Unassigned",
                    "scheduled_at": v.scheduled_at.strftime("%Y-%m-%d %H:%M") if v.scheduled_at else "Not set",
                    "patient_code": patient.patient_code,
                    "patient_name": patient.full_name,
                }
                for v in visits
            ],
        }

    # Global upcoming appointments in next `days_ahead` days
    upcoming_q = (
        db.query(Visit, Patient.patient_code, Patient.full_name)
        .join(Patient, Visit.patient_id == Patient.id)
        .filter(
            Visit.scheduled_at >= now,
            Visit.scheduled_at <= end_dt,
            Visit.status.in_(["Scheduled", "Checked In", "In Consultation"]),
        )
    )
    total_upcoming = upcoming_q.count()
    rows = upcoming_q.order_by(Visit.scheduled_at.asc()).limit(10).all()

    return {
        "found": True,
        "scope": "global",
        "days_ahead": days_ahead,
        "total_upcoming": total_upcoming,
        "appointments": [
            {
                "visit_code": v.visit_code,
                "visit_type": v.visit_type,
                "status": v.status,
                "department": v.department,
                "doctor_name": v.doctor_name or "Unassigned",
                "scheduled_at": v.scheduled_at.strftime("%Y-%m-%d %H:%M") if v.scheduled_at else "Not set",
                "patient_code": pcode,
                "patient_name": pname,
            }
            for v, pcode, pname in rows
        ],
    }


def get_patient_statistics(db: Session) -> Dict[str, Any]:
    total_patients = db.query(func.count(Patient.id)).scalar() or 0
    today_registrations = (
        db.query(func.count(Patient.id))
        .filter(Patient.admission_date == date.today())
        .scalar()
        or 0
    )

    status_rows = (
        db.query(Patient.treatment_status, func.count(Patient.id))
        .group_by(Patient.treatment_status)
        .all()
    )
    by_status = {
        (st.value if hasattr(st, "value") else str(st)): cnt
        for st, cnt in status_rows
        if st is not None
    }

    active_treatments = by_status.get(TreatmentStatus.UNDER_TREATMENT.value, 0)
    completed_treatments = (
        by_status.get(TreatmentStatus.DISCHARGED.value, 0)
        + by_status.get(TreatmentStatus.IN_REMISSION.value, 0)
    )

    return {
        "total_patients": total_patients,
        "today_registrations": today_registrations,
        "active_treatments": active_treatments,
        "completed_treatments": completed_treatments,
        "by_status": by_status,
    }


def get_cancer_type_distribution(db: Session) -> Dict[str, Any]:
    total_patients = db.query(func.count(Patient.id)).scalar() or 0
    rows = (
        db.query(Patient.cancer_type_site, func.count(Patient.id))
        .group_by(Patient.cancer_type_site)
        .order_by(func.count(Patient.id).desc())
        .limit(10)
        .all()
    )
    items = [
        {
            "cancer_type": site if site and site.strip() and site.strip() != "-" else "Unspecified",
            "count": cnt,
            "percentage": round((cnt / total_patients) * 100, 1) if total_patients > 0 else 0.0,
        }
        for site, cnt in rows
    ]
    return {"total_patients": total_patients, "distribution": items}
