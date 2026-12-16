"""
Local Multilingual Response Formatter
=====================================
Formats verified MySQL query results into clean Markdown answers in English,
Hindi, or Hinglish matching the user's input language.
Never invents missing fields and never returns raw SQL or stack traces.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.services.assistant.intent_parser import LanguageCode


def format_disambiguation(
    candidates: List[Dict[str, Any]],
    lang: LanguageCode,
) -> str:
    if lang == "hi":
        header = "एक से अधिक मिलते-जुलते मरीज़ मिले हैं। कृपया सही मरीज़ चुनें:"
    elif lang == "hinglish":
        header = "Ek se zyada matching patients mile hain. Kripya sahi patient select karein:"
    else:
        header = "Multiple patients match that name. Please select the patient you want to inspect:"

    lines = [header, ""]
    for c in candidates:
        site = c.get("cancer_type_site") or "Unspecified"
        st = c.get("treatment_status") or "Unknown"
        lines.append(f"- **{c['full_name']}** (`{c['patient_code']}`) — {site} · {st}")
    return "\n".join(lines)


def format_not_found(identifier: Optional[str], lang: LanguageCode) -> str:
    label = f" (`{identifier}`)" if identifier else ""
    if lang == "hi":
        return f"क्षमा करें, इस पहचान{label} के लिए कोई मरीज़ रिकॉर्ड नहीं मिला।"
    if lang == "hinglish":
        return f"Maaf kijiye, is reference{label} ke liye koi matching patient record nahi mila."
    return f"No matching patient record was found{label} in the Onco Sphere registry."


def format_medical_redirect(lang: LanguageCode) -> str:
    if lang == "hi":
        return (
            "मैं केवल अधिकृत Onco Sphere डेटाबेस से मरीज़ रिकॉर्ड और आँकड़े दिखा सकता हूँ। "
            "चिकित्सीय निदान, दवा या उपचार निर्णय के लिए कृपया संबंधित ऑन्कोलॉजिस्ट से परामर्श लें।"
        )
    if lang == "hinglish":
        return (
            "Main sirf Onco Sphere database se patient records aur statistics dikha sakta hoon. "
            "Medical diagnosis, dawai ya treatment decision ke liye kripya treating oncologist se salah lein."
        )
    return (
        "I am a patient record retrieval assistant and cannot provide medical diagnoses, "
        "prescriptions, or treatment recommendations. Please consult the treating oncologist for clinical decisions."
    )


def format_help(lang: LanguageCode) -> str:
    if lang == "hi":
        return (
            "नमस्ते! मैं **Onco Assistant** हूँ। आप मुझसे अधिकृत मरीज़ रिकॉर्ड के बारे में पूछ सकते हैं:\n\n"
            "- **मरीज़ प्रोफ़ाइल व निदान:** *\"ICSR-00001 की जानकारी दिखाओ\"*\n"
            "- **उपचार स्थिति:** *\"कितने मरीज़ों का इलाज सक्रिय है?\"*\n"
            "- **आगामी अपॉइंटमेंट:** *\"अगले 7 दिनों में कितनी अपॉइंटमेंट हैं?\"*\n"
            "- **कैंसर आँकड़े:** *\"कैंसर प्रकार वितरण और कुल मरीज़ बताओ\"*"
        )
    if lang == "hinglish":
        return (
            "Namaste! Main **Onco Assistant** hoon. Aap mujhse authorized patient records ke baare mein pooch sakte hain:\n\n"
            "- **Patient Profile & Diagnosis:** *\"ICSR-00001 ki patient details batao\"*\n"
            "- **Treatment Status:** *\"Kitne patients ka treatment active hai?\"*\n"
            "- **Appointments:** *\"Agle 7 din mein kitni appointments hain?\"*\n"
            "- **Cancer Statistics:** *\"Cancer distribution aur total patients batao\"*"
        )
    return (
        "Hello! I am **Onco Assistant**. I can retrieve authorized patient records and institute metrics from Onco Sphere:\n\n"
        "- **Patient Profile & Diagnosis:** *\"Show patient profile for ICSR-00001\"*\n"
        "- **Treatment Status & History:** *\"How many patients have active treatments?\"*\n"
        "- **Appointments & Visits:** *\"Show upcoming appointments in the next 7 days\"*\n"
        "- **Cohort Analytics:** *\"Explore cancer type distribution\"*"
    )


def format_unsupported(lang: LanguageCode) -> str:
    if lang == "hi":
        return (
            "मैं केवल Onco Sphere मरीज़ रिकॉर्ड, उपचार स्थिति, अपॉइंटमेंट और रजिस्ट्री आँकड़ों से जुड़े प्रश्नों में सहायता कर सकता हूँ।"
        )
    if lang == "hinglish":
        return (
            "Main sirf Onco Sphere patient records, treatment status, appointments aur registry statistics ke sawalon mein madad kar sakta hoon."
        )
    return (
        "I can only assist with authorized Onco Sphere patient records, diagnosis summaries, "
        "treatment statuses, scheduled visits, and cohort statistics."
    )


def format_patient_profile(p: Dict[str, Any], lang: LanguageCode, focus: str = "profile") -> str:
    age_txt = f"{p['age']} yrs" if p.get("age") is not None else "Not available"
    if focus == "diagnosis":
        if lang == "hi":
            title = "मरीज़ निदान सारांश:"
        elif lang == "hinglish":
            title = "Patient diagnosis summary mil gaya hai:"
        else:
            title = "Here is the patient's diagnosis summary:"
        return (
            f"{title}\n\n"
            f"- **Name:** {p['full_name']} (`{p['patient_code']}`)\n"
            f"- **Primary Diagnosis:** {p['primary_diagnosis']}\n"
            f"- **Cancer Site:** {p['cancer_type_site']}\n"
            f"- **Cancer Stage:** {p['cancer_stage']}\n"
            f"- **Department:** {p['department']}\n"
            f"- **Assigned Doctor:** {p['assigned_doctor']}"
        )

    if focus == "treatment_status":
        if lang == "hi":
            title = "मरीज़ की वर्तमान उपचार स्थिति:"
        elif lang == "hinglish":
            title = "Patient ka current treatment status:"
        else:
            title = "Here is the patient's current treatment status:"
        return (
            f"{title}\n\n"
            f"- **Name:** {p['full_name']} (`{p['patient_code']}`)\n"
            f"- **Treatment Status:** **{p['treatment_status']}**\n"
            f"- **Department:** {p['department']}\n"
            f"- **Assigned Doctor:** {p['assigned_doctor']}\n"
            f"- **Admission Date:** {p['admission_date']}"
        )

    if lang == "hi":
        title = "मुझे संबंधित मरीज़ का रिकॉर्ड मिल गया है:"
    elif lang == "hinglish":
        title = "Mujhe matching patient record mil gaya hai:"
    else:
        title = "I found the matching patient record:"

    return (
        f"{title}\n\n"
        f"- **Name:** {p['full_name']}\n"
        f"- **Patient ID:** `{p['patient_code']}`\n"
        f"- **Age / Gender:** {age_txt} · {p['gender']}\n"
        f"- **Blood Group:** {p['blood_group']}\n"
        f"- **Cancer Type:** {p['cancer_type_site']}\n"
        f"- **Primary Diagnosis:** {p['primary_diagnosis']}\n"
        f"- **Cancer Stage:** {p['cancer_stage']}\n"
        f"- **Treatment Status:** {p['treatment_status']}\n"
        f"- **Assigned Doctor:** {p['assigned_doctor']} ({p['department']})\n"
        f"- **Registration Date:** {p['admission_date']}"
    )


def format_treatment_history(data: Dict[str, Any], lang: LanguageCode) -> str:
    p = data["patient"]
    treatments = data["treatments"]
    if not treatments:
        if lang == "hi":
            return f"**{p['full_name']}** (`{p['patient_code']}`) के लिए कोई प्रक्रिया-आधारित उपचार इतिहास दर्ज नहीं है। वर्तमान स्थिति: **{p['treatment_status']}**।"
        if lang == "hinglish":
            return f"**{p['full_name']}** (`{p['patient_code']}`) ke liye koi recorded treatment procedure history nahi mili. Current status: **{p['treatment_status']}**."
        return f"No procedure-level treatment history is recorded for **{p['full_name']}** (`{p['patient_code']}`). Current status: **{p['treatment_status']}**."

    header = (
        f"**{p['full_name']}** (`{p['patient_code']}`) — Recorded Treatments (Status: **{p['treatment_status']}**):"
        if lang == "en"
        else f"**{p['full_name']}** (`{p['patient_code']}`) — Treatment History (Status: **{p['treatment_status']}**):"
    )
    lines = [header, ""]
    for tr in treatments:
        lines.append(
            f"- **{tr['procedure_type']}** ({tr['date']}) · {tr['department']} · {tr['performed_by']} (`{tr['visit_code']}`)"
        )
    return "\n".join(lines)


def format_appointments(data: Dict[str, Any], lang: LanguageCode) -> str:
    appts = data.get("appointments", [])
    if data.get("scope") == "patient":
        p = data["patient"]
        if not appts:
            if lang == "hi":
                return f"**{p['full_name']}** (`{p['patient_code']}`) के लिए कोई अपॉइंटमेंट रिकॉर्ड नहीं मिला।"
            if lang == "hinglish":
                return f"**{p['full_name']}** (`{p['patient_code']}`) ke liye koi appointment record nahi mila."
            return f"No visits or appointments are currently recorded for **{p['full_name']}** (`{p['patient_code']}`)."
        lines = [f"Visits & appointments for **{p['full_name']}** (`{p['patient_code']}`):", ""]
        for a in appts:
            lines.append(
                f"- `{a['visit_code']}` · **{a['scheduled_at']}** · {a['visit_type']} — **{a['status']}** ({a['doctor_name']}, {a['department']})"
            )
        return "\n".join(lines)

    days_ahead = data.get("days_ahead", 7)
    total = data.get("total_upcoming", 0)
    if lang == "hi":
        summary = f"अगले **{days_ahead}** दिनों में **{total}** आगामी अपॉइंटमेंट निर्धारित हैं।"
    elif lang == "hinglish":
        summary = f"Agle **{days_ahead}** din mein **{total}** upcoming appointments scheduled hain."
    else:
        summary = f"There are **{total}** upcoming appointments scheduled in the next **{days_ahead}** days."

    if not appts:
        return summary

    lines = [summary, ""]
    for a in appts:
        lines.append(
            f"- **{a['patient_name']}** (`{a['patient_code']}`) · {a['scheduled_at']} · {a['visit_type']} — {a['status']} ({a['doctor_name']})"
        )
    return "\n".join(lines)


def format_statistics(stats: Dict[str, Any], lang: LanguageCode, focus: str = "all") -> str:
    if focus == "daily":
        cnt = stats["today_registrations"]
        if lang == "hi":
            return f"आज **{cnt}** नए मरीज़ पंजीकृत हुए हैं। (कुल मरीज़: **{stats['total_patients']}**)"
        if lang == "hinglish":
            return f"Aaj **{cnt}** naye patients register hue hain. (Total patients: **{stats['total_patients']}**)"
        return f"There are **{cnt}** new patient registrations today (out of **{stats['total_patients']}** total registered patients)."

    if lang == "hi":
        lines = [
            "ऑन्को स्फीयर रजिस्ट्री सारांश:",
            "",
            f"- **कुल पंजीकृत मरीज़:** {stats['total_patients']}",
            f"- **सक्रिय उपचार (Under Treatment):** {stats['active_treatments']}",
            f"- **पूर्ण / रिमिशन (In Remission / Discharged):** {stats['completed_treatments']}",
            f"- **आज के नए पंजीकरण:** {stats['today_registrations']}",
        ]
    elif lang == "hinglish":
        lines = [
            "Onco Sphere registry statistics:",
            "",
            f"- **Total Registered Patients:** {stats['total_patients']}",
            f"- **Active Treatment Patients:** {stats['active_treatments']}",
            f"- **Completed / In Remission:** {stats['completed_treatments']}",
            f"- **Today's Registrations:** {stats['today_registrations']}",
        ]
    else:
        lines = [
            "Here are the live Onco Sphere patient registry statistics:",
            "",
            f"- **Total Registered Patients:** {stats['total_patients']}",
            f"- **Active Treatments (Under Treatment):** {stats['active_treatments']}",
            f"- **Completed / In Remission:** {stats['completed_treatments']}",
            f"- **New Registrations Today:** {stats['today_registrations']}",
        ]

    if stats.get("by_status"):
        lines.append("")
        lines.append("**By Treatment Status:**")
        for st_label, cnt in stats["by_status"].items():
            lines.append(f"- {st_label}: **{cnt}**")
    return "\n".join(lines)


def format_cancer_distribution(data: Dict[str, Any], lang: LanguageCode) -> str:
    dist = data.get("distribution", [])
    total = data.get("total_patients", 0)
    if not dist:
        return "No cancer distribution records are currently available."

    if lang == "hi":
        header = f"कुल **{total}** मरीज़ों का कैंसर प्रकार वितरण (शीर्ष {len(dist)}):"
    elif lang == "hinglish":
        header = f"Total **{total}** patients ka cancer type distribution (Top {len(dist)}):"
    else:
        header = f"Top **{len(dist)}** cancer classifications across **{total}** registered patients:"

    lines = [header, ""]
    for item in dist:
        lines.append(
            f"- **{item['cancer_type']}**: {item['count']} patients ({item['percentage']}%)"
        )
    return "\n".join(lines)
