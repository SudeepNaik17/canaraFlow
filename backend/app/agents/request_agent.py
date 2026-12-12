import json
import re
import time
from datetime import date, timedelta
from typing import Any

from app.config import get_settings

settings = get_settings()

SUPPORTED_INTENTS = {
    "leave_application",
    "complaint_registration",
    "certificate_request",
    "attendance_inquiry",
    "fee_inquiry",
    "knowledge_query",
}

CERTIFICATE_TYPES = [
    ("Bonafide Certificate", ["bonafide", "bona fide"]),
    ("Character and Conduct Certificate", ["character", "conduct"]),
    ("Fee Structure Letter", ["fee structure", "tuition verification", "loan letter", "fee letter"]),
    ("Course Completion Certificate", ["course completion", "provisional", "completion certificate"]),
]


def _extract_dates_from_text(text: str) -> list[str]:
    found: list[str] = []
    # ISO YYYY-MM-DD
    for m in re.findall(r"\b(\d{4}-\d{2}-\d{2})\b", text):
        try:
            date.fromisoformat(m)
            found.append(m)
        except ValueError:
            pass

    # DD/MM/YYYY or DD-MM-YYYY
    if not found:
        for m in re.findall(r"\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b", text):
            d, mo, y = int(m[0]), int(m[1]), int(m[2])
            try:
                found.append(date(y, mo, d).isoformat())
            except ValueError:
                pass

    # Relative keywords ("today", "tomorrow", "for N days")
    lower = text.lower()
    today = date.today()
    if not found:
        if "tomorrow" in lower:
            start = today + timedelta(days=1)
            found.append(start.isoformat())
        elif "today" in lower:
            found.append(today.isoformat())

    days_match = re.search(r"\bfor\s+(\d{1,2})\s+days?\b", lower)
    if len(found) == 1 and days_match:
        n_days = max(1, min(30, int(days_match.group(1))))
        start_dt = date.fromisoformat(found[0])
        end_dt = start_dt + timedelta(days=n_days - 1)
        found.append(end_dt.isoformat())

    return found


def _classify_intent_deterministic(combined_text: str, current_text: str) -> str:
    lower = combined_text.lower()
    cur_lower = current_text.lower()

    # Direct question signals for policy / fee / attendance
    is_question = "?" in cur_lower or cur_lower.startswith(
        ("what", "how", "when", "where", "can i", "do i", "is there", "tell me", "check", "show")
    )

    if any(k in cur_lower for k in ["my attendance", "attendance percentage", "attendance status", "check attendance", "show attendance"]):
        return "attendance_inquiry"
    if "attendance" in cur_lower and any(k in cur_lower for k in ["my", "check", "current", "course", "courses"]):
        return "attendance_inquiry"

    if any(k in cur_lower for k in ["fee policy", "late fee", "scholarship", "tuition", "fee receipt", "fee payment", "fee structure policy"]):
        if "certificate" not in cur_lower and "letter" not in cur_lower and "apply" not in cur_lower and "request" not in cur_lower:
            return "fee_inquiry"

    if any(k in lower for k in ["leave", "absent", "sick", "medical leave", "on-duty", "od leave"]):
        if is_question and any(k in cur_lower for k in ["policy", "rule", "rules", "minimum", "how many", "allowed", "require", "condonation"]):
            return "knowledge_query"
        return "leave_application"

    if any(k in lower for k in ["certificate", "bonafide", "bona fide", "character certificate", "transcript", "provisional"]):
        if is_question and any(k in cur_lower for k in ["policy", "eligibility", "criteria", "how long", "processing time", "rules"]):
            return "knowledge_query"
        return "certificate_request"

    if any(k in lower for k in ["complaint", "grievance", "broken", "not working", "outage", "wi-fi", "wifi", "leak", "hostel", "projector", "ac ", "water", "harassment", "discrepancy", "issue with"]):
        if is_question and any(k in cur_lower for k in ["policy", "sla", "priority", "matrix"]):
            return "knowledge_query"
        return "complaint_registration"

    if any(k in lower for k in ["attendance", "fee", "scholarship", "policy", "rule", "guideline", "exam", "condonation", "document"]):
        return "knowledge_query"

    return "knowledge_query"


def _extract_fields_deterministic(intent: str, combined_text: str) -> dict[str, Any]:
    lower = combined_text.lower()
    extracted: dict[str, Any] = {}

    if intent == "leave_application":
        dates = _extract_dates_from_text(combined_text)
        if len(dates) >= 2:
            extracted["start_date"] = dates[0]
            extracted["end_date"] = dates[1]
        elif len(dates) == 1:
            extracted["start_date"] = dates[0]
            if any(k in lower for k in ["single day", "one day", "only on", "for 1 day"]):
                extracted["end_date"] = dates[0]

        if any(k in lower for k in ["medical", "fever", "sick", "hospital", "doctor", "ill", "health"]):
            extracted["leave_type"] = "Medical"
        elif any(k in lower for k in ["hackathon", "symposium", "conference", "on-duty", "od", "workshop", "sports", "competition"]):
            extracted["leave_type"] = "Academic/OD"
        else:
            extracted["leave_type"] = "Personal"

        reason_match = re.search(r"(?:because|due to|for|reason[:\s]+)\s+([^.!?\n]{4,250})", combined_text, re.IGNORECASE)
        if reason_match:
            candidate = reason_match.group(1).strip()
            # Filter out date-only capture like "for 3 days"
            if not re.fullmatch(r"\d+\s+days?", candidate, re.IGNORECASE):
                extracted["reason"] = candidate
        elif any(k in lower for k in ["fever", "sick", "hospital", "family", "hackathon", "conference", "wedding", "emergency"]):
            extracted["reason"] = combined_text.strip()[:250]

    elif intent == "complaint_registration":
        loc_match = re.search(
            r"(?:in|at|near|room|block|lab|hostel)\s+([A-Za-z0-9\s\-]{2,40})",
            combined_text,
            re.IGNORECASE,
        )
        if loc_match:
            extracted["location"] = loc_match.group(0).strip()[:100]

        if any(k in lower for k in ["wifi", "wi-fi", "network", "internet", "portal", "lms", "email", "computer", "workstation", "server"]):
            extracted["category"] = "IT & Network Services"
        elif any(k in lower for k in ["hostel", "water", "room", "electricity", "ac", "projector", "fan", "toilet", "sanitation", "mess"]):
            extracted["category"] = "Hostel & Campus Facilities"
        elif any(k in lower for k in ["exam", "hall ticket", "grade", "marks", "re-evaluation", "result"]):
            extracted["category"] = "Examination Cell"
        elif any(k in lower for k in ["fee", "receipt", "scholarship", "refund", "payment", "accounts"]):
            extracted["category"] = "Finance & Accounts"
        else:
            extracted["category"] = "Academic Affairs"

        # Determine if user actually described an issue vs generic intent
        generic_phrases = {"i want to file a complaint", "file a complaint", "submit a complaint", "register complaint", "complaint"}
        cleaned = re.sub(r"[^a-z\s]", "", lower).strip()
        if len(combined_text.strip()) >= 15 and cleaned not in generic_phrases:
            extracted["description"] = combined_text.strip()

    elif intent == "certificate_request":
        for cert_label, keywords in CERTIFICATE_TYPES:
            if any(kw in lower for kw in keywords):
                extracted["certificate_type"] = cert_label
                break

        purpose_match = re.search(
            r"(?:for|purpose[:\s]+)\s+([^.!?\n]{4,200})",
            combined_text,
            re.IGNORECASE,
        )
        if purpose_match:
            cand = purpose_match.group(1).strip()
            if not any(kw in cand.lower() for _, kws in CERTIFICATE_TYPES for kw in kws):
                extracted["purpose"] = cand
        for kw in ["passport", "visa", "bank", "loan", "internship", "scholarship", "job", "higher studies", "placement"]:
            if kw in lower and "purpose" not in extracted:
                extracted["purpose"] = f"Required for {kw} documentation"
                break

    return extracted


def _check_missing_fields(intent: str, extracted: dict[str, Any]) -> tuple[list[str], str]:
    if intent == "leave_application":
        missing = [f for f in ("start_date", "end_date", "reason") if not extracted.get(f)]
        if missing:
            return missing, (
                f"To submit your leave application, I still need: **{', '.join(missing)}**. "
                "Please reply with the dates in YYYY-MM-DD format and your reason "
                "(for example: `2026-12-15 to 2026-12-17 for medical fever`)."
            )
    elif intent == "complaint_registration":
        if not extracted.get("description"):
            return ["description"], (
                "Please describe the issue you are facing and the campus/hostel location so I can route "
                "your complaint to the appropriate department."
            )
    elif intent == "certificate_request":
        missing = [f for f in ("certificate_type", "purpose") if not extracted.get(f)]
        if missing:
            return missing, (
                f"To process your certificate request, please specify: **{', '.join(missing)}**. "
                "Supported certificates are Bonafide Certificate, Character and Conduct Certificate, "
                "Fee Structure Letter, and Course Completion Certificate."
            )
    return [], ""


def understand_request(message: str, conversation_history: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Request Understanding Agent: classifies intent, extracts structured JSON, and checks completeness."""
    start = time.perf_counter()
    history = conversation_history or []

    # Combine recent user turns from the current conversation for multi-turn slot filling
    recent_user_turns = [
        h.get("content", "")
        for h in history[-4:]
        if h.get("role") == "user" and h.get("content")
    ]
    combined_text = " | ".join([*recent_user_turns, message]).strip()

    mode = "deterministic_fallback"
    intent = _classify_intent_deterministic(combined_text, message)
    extracted = _extract_fields_deterministic(intent, combined_text)

    if settings.llm_configured:
        try:
            from app.services.llm_client import generate_llm_text

            prompt = (
                "You are the Request Understanding Agent for CampusFlow AI.\n"
                "Classify the user's request into one of: "
                "leave_application, complaint_registration, certificate_request, attendance_inquiry, fee_inquiry, knowledge_query.\n"
                "Extract structured JSON fields using conversation context.\n"
                "For leave_application extract: leave_type (Medical|Academic/OD|Personal), start_date (YYYY-MM-DD), end_date (YYYY-MM-DD), reason.\n"
                "For complaint_registration extract: category, location, description.\n"
                "For certificate_request extract: certificate_type (Bonafide Certificate|Character and Conduct Certificate|Fee Structure Letter|Course Completion Certificate), purpose.\n"
                "Return ONLY valid JSON with keys: intent, extracted_fields (object).\n"
                f"Conversation history user turns: {json.dumps(recent_user_turns)}\n"
                f"Latest message: {message}"
            )
            text_out, llm_mode = generate_llm_text(prompt)
            if text_out:
                raw = re.sub(r"^```(?:json)?|```$", "", text_out, flags=re.MULTILINE).strip()
                parsed = json.loads(raw)
                if parsed.get("intent") in SUPPORTED_INTENTS:
                    intent = parsed["intent"]
                    llm_fields = parsed.get("extracted_fields") or {}
                    for k, v in llm_fields.items():
                        if v is not None and str(v).strip():
                            extracted[k] = v
                    if llm_mode:
                        mode = llm_mode
        except Exception:
            pass

    missing_fields, follow_up_question = _check_missing_fields(intent, extracted)
    duration_ms = int((time.perf_counter() - start) * 1000)

    return {
        "intent": intent,
        "extracted_fields": extracted,
        "needs_follow_up": bool(missing_fields),
        "missing_fields": missing_fields,
        "follow_up_question": follow_up_question,
        "execution_mode": mode,
        "duration_ms": duration_ms,
    }
