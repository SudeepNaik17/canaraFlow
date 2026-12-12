import time
from dataclasses import dataclass, field
from datetime import date
from typing import Any
from sqlalchemy.orm import Session

from app.models.models import Attendance, LeaveApplication, Request, Student, User


SUPPORTED_CERTIFICATE_TYPES = {
    "Bonafide Certificate",
    "Character and Conduct Certificate",
    "Fee Structure Letter",
    "Course Completion Certificate",
}


@dataclass
class VerificationResult:
    is_valid: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    checks_performed: list[str] = field(default_factory=list)
    verified_student_id: int | None = None
    verified_roll_number: str | None = None
    duration_ms: int = 0


def verify_student_request(
    db: Session,
    *,
    current_user: User,
    intent: str,
    payload: dict[str, Any],
) -> VerificationResult:
    """
    Verification Agent: deterministically validates authenticated student identity,
    request fields, and institutional policies. Never delegates verification truth to an LLM.
    """
    start = time.perf_counter()
    errors: list[str] = []
    warnings: list[str] = []
    checks: list[str] = []

    checks.append("authenticated_session_identity")
    if current_user.role != "student":
        errors.append("Only authenticated student accounts can submit student workflow requests.")
        return VerificationResult(
            is_valid=False,
            errors=errors,
            warnings=warnings,
            checks_performed=checks,
            duration_ms=int((time.perf_counter() - start) * 1000),
        )

    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        errors.append("No active student registry profile linked to this user account.")
        return VerificationResult(
            is_valid=False,
            errors=errors,
            warnings=warnings,
            checks_performed=checks,
            duration_ms=int((time.perf_counter() - start) * 1000),
        )

    checks.append(f"enrollment_status:{student.enrollment_status}")
    if student.enrollment_status != "active":
        errors.append(f"Student enrollment status is '{student.enrollment_status}'; active enrollment is required.")

    if intent == "leave_application":
        start_raw = payload.get("start_date")
        end_raw = payload.get("end_date")
        reason = (payload.get("reason") or "").strip()
        leave_type = (payload.get("leave_type") or "Personal").strip()

        checks.append("leave_required_fields")
        try:
            start_dt = start_raw if isinstance(start_raw, date) else date.fromisoformat(str(start_raw))
            end_dt = end_raw if isinstance(end_raw, date) else date.fromisoformat(str(end_raw))
        except Exception:
            errors.append("Invalid start_date or end_date format. Expected YYYY-MM-DD.")
            start_dt = end_dt = None

        if start_dt and end_dt:
            if end_dt < start_dt:
                errors.append("Leave end_date cannot be earlier than start_date.")
            total_days = (end_dt - start_dt).days + 1
            if total_days > 30:
                errors.append("Single leave application cannot exceed 30 calendar days.")
            if leave_type.lower() == "medical" and total_days > 3:
                warnings.append(
                    "Medical leave exceeding 3 consecutive working days requires a medical certificate per POL-ACAD-2026-01."
                )

            # Check overlapping active leave applications
            checks.append("duplicate_leave_overlap_check")
            overlaps = (
                db.query(LeaveApplication)
                .join(Request, LeaveApplication.request_id == Request.id)
                .filter(
                    LeaveApplication.student_id == student.id,
                    Request.status.in_(["Submitted", "Under Verification", "Pending Approval", "Approved"]),
                    LeaveApplication.start_date <= end_dt,
                    LeaveApplication.end_date >= start_dt,
                )
                .count()
            )
            if overlaps > 0:
                errors.append("An active or approved leave request already overlaps the requested dates.")

        if len(reason) < 5:
            errors.append("Leave reason must contain at least 5 characters.")

        # Check attendance compliance against 75% institutional rule
        checks.append("attendance_policy_75_percent_check")
        att_rows = db.query(Attendance).filter(Attendance.student_id == student.id).all()
        low_courses = [f"{a.course_code} ({a.percentage:.1f}%)" for a in att_rows if a.percentage < 75.0]
        if low_courses:
            warnings.append(
                f"Attendance below 75% policy threshold in: {', '.join(low_courses)}. Flagged for Faculty Advisor review."
            )

    elif intent == "complaint_registration":
        checks.append("complaint_description_check")
        desc = (payload.get("description") or "").strip()
        if len(desc) < 8:
            errors.append("Complaint description must provide at least 8 characters of detail.")

    elif intent == "certificate_request":
        checks.append("certificate_type_and_eligibility")
        cert_type = (payload.get("certificate_type") or "").strip()
        purpose = (payload.get("purpose") or "").strip()
        if cert_type not in SUPPORTED_CERTIFICATE_TYPES:
            errors.append(
                f"Unsupported certificate type '{cert_type}'. Supported types: {', '.join(sorted(SUPPORTED_CERTIFICATE_TYPES))}."
            )
        if len(purpose) < 5:
            errors.append("Certificate purpose must be at least 5 characters.")
        if not student.disciplinary_clear:
            errors.append("Certificate issuance is blocked due to a disciplinary hold on the student record.")
        if cert_type in {"Fee Structure Letter", "Course Completion Certificate"} and not student.fee_clear:
            errors.append(f"'{cert_type}' requires fee clearance verification (fee_clear=true).")

    duration_ms = int((time.perf_counter() - start) * 1000)
    return VerificationResult(
        is_valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        checks_performed=checks,
        verified_student_id=student.id,
        verified_roll_number=student.roll_number,
        duration_ms=duration_ms,
    )
