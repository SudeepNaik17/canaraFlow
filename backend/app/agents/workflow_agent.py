import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session

from app.agents.audit_agent import record_audit_event
from app.agents.notification_agent import notify_workflow_decision
from app.config import CERTIFICATES_DIR
from app.models.models import (
    Approval,
    CertificateRequest,
    Complaint,
    Department,
    Faculty,
    LeaveApplication,
    Request,
    Student,
    User,
)

WORKFLOW_STATES = (
    "Submitted",
    "Under Verification",
    "Pending Approval",
    "Approved",
    "Rejected",
    "Completed",
)


def _generate_request_code(db: Session) -> str:
    count = db.query(Request).count() + 1
    year = datetime.now(timezone.utc).year
    candidate = f"REQ-{year}-{count:04d}"
    while db.query(Request).filter(Request.request_code == candidate).first():
        count += 1
        candidate = f"REQ-{year}-{count:04d}"
    return candidate


def _determine_complaint_routing(db: Session, description: str, category_hint: str | None) -> tuple[Department, str, str]:
    """Rule-based department routing & priority classification per POL-OPS-2026-03."""
    text = f"{category_hint or ''} {description}".lower()

    if any(k in text for k in ["wifi", "wi-fi", "network", "internet", "portal", "lms", "email", "workstation", "server", "it "]):
        dept_code = "IT"
        category = "IT & Network Services"
    elif any(k in text for k in ["hostel", "water", "room", "electrical", "ac", "projector", "sanitation", "facility", "leak", "fan"]):
        dept_code = "FAC"
        category = "Hostel & Campus Facilities"
    elif any(k in text for k in ["exam", "hall ticket", "grade", "marks", "re-evaluation", "result"]):
        dept_code = "EXAM"
        category = "Examination Cell"
    elif any(k in text for k in ["fee", "receipt", "scholarship", "refund", "payment", "finance", "accounts"]):
        dept_code = "FIN"
        category = "Finance & Accounts"
    else:
        dept_code = "ACAD"
        category = "Academic Affairs"

    dept = db.query(Department).filter(Department.code == dept_code).first()
    if not dept:
        dept = db.query(Department).first()

    # Deterministic priority rules
    if any(k in text for k in ["safety", "fire", "shock", "harassment", "security", "outage", "urgent", "emergency", "no water", "hall ticket"]):
        priority = "High"
    elif any(k in text for k in ["broken", "down", "not working", "discrepancy", "repair", "error", "leak"]):
        priority = "Medium"
    else:
        priority = "Low"

    return dept, category, priority


def create_leave_workflow(
    db: Session,
    *,
    student: Student,
    payload: dict[str, Any],
    verification_notes: str,
) -> tuple[Request, User | None]:
    start_dt = payload["start_date"] if isinstance(payload["start_date"], date) else date.fromisoformat(str(payload["start_date"]))
    end_dt = payload["end_date"] if isinstance(payload["end_date"], date) else date.fromisoformat(str(payload["end_date"]))
    total_days = (end_dt - start_dt).days + 1
    leave_type = payload.get("leave_type") or "Personal"
    reason = payload["reason"].strip()

    # Route to assigned Faculty Advisor or department faculty member
    assignee_user: User | None = None
    if student.advisor_faculty_id:
        fac = db.query(Faculty).filter(Faculty.id == student.advisor_faculty_id).first()
        if fac:
            assignee_user = db.query(User).filter(User.id == fac.user_id).first()
    if not assignee_user:
        fac = db.query(Faculty).filter(Faculty.department_id == student.department_id).first()
        if fac:
            assignee_user = db.query(User).filter(User.id == fac.user_id).first()

    req = Request(
        request_code=_generate_request_code(db),
        student_id=student.id,
        request_type="leave",
        title=f"{leave_type} Leave ({start_dt.isoformat()} to {end_dt.isoformat()})",
        description=reason,
        status="Pending Approval",
        department_id=student.department_id,
        assigned_to_user_id=assignee_user.id if assignee_user else None,
        priority="Medium",
        ai_summary=f"{leave_type} leave for {total_days} day(s), routed to Faculty Advisor for human approval.",
        ai_extracted_json=json.dumps(payload, default=str),
        verification_notes=verification_notes,
    )
    db.add(req)
    db.flush()

    leave = LeaveApplication(
        request_id=req.id,
        student_id=student.id,
        leave_type=leave_type,
        start_date=start_dt,
        end_date=end_dt,
        total_days=total_days,
        reason=reason,
        supporting_doc_note=payload.get("supporting_doc_note"),
    )
    db.add(leave)

    if assignee_user:
        approval = Approval(
            request_id=req.id,
            approver_user_id=assignee_user.id,
            approver_role="faculty",
            decision="Pending",
        )
        db.add(approval)

    db.flush()
    return req, assignee_user


def create_complaint_workflow(
    db: Session,
    *,
    student: Student,
    payload: dict[str, Any],
    verification_notes: str,
) -> tuple[Request, User | None]:
    description = payload["description"].strip()
    dept, category, priority = _determine_complaint_routing(db, description, payload.get("category"))
    admin_user = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).order_by(User.id.asc()).first()

    req = Request(
        request_code=_generate_request_code(db),
        student_id=student.id,
        request_type="complaint",
        title=f"{category} Complaint",
        description=description,
        status="Pending Approval",
        department_id=dept.id,
        assigned_to_user_id=admin_user.id if admin_user else None,
        priority=priority,
        ai_summary=f"Classified under '{category}' with '{priority}' priority; routed to {dept.name}.",
        ai_extracted_json=json.dumps({**payload, "category": category, "priority": priority}, default=str),
        verification_notes=verification_notes,
    )
    db.add(req)
    db.flush()

    complaint = Complaint(
        request_id=req.id,
        student_id=student.id,
        category=category,
        location=payload.get("location"),
        priority=priority,
        description=description,
    )
    db.add(complaint)

    if admin_user:
        approval = Approval(
            request_id=req.id,
            approver_user_id=admin_user.id,
            approver_role="admin",
            decision="Pending",
        )
        db.add(approval)

    db.flush()
    return req, admin_user


def create_certificate_workflow(
    db: Session,
    *,
    student: Student,
    payload: dict[str, Any],
    verification_notes: str,
) -> tuple[Request, User | None]:
    cert_type = payload["certificate_type"].strip()
    purpose = payload["purpose"].strip()
    dept = db.query(Department).filter(Department.code == "ACAD").first() or db.query(Department).filter(Department.id == student.department_id).first()
    admin_user = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).order_by(User.id.asc()).first()

    req = Request(
        request_code=_generate_request_code(db),
        student_id=student.id,
        request_type="certificate",
        title=f"{cert_type} Request",
        description=f"Purpose: {purpose}",
        status="Pending Approval",
        department_id=dept.id,
        assigned_to_user_id=admin_user.id if admin_user else None,
        priority="Medium",
        ai_summary=f"Eligibility verified for {cert_type}; awaiting authorized Administrator approval prior to issuance.",
        ai_extracted_json=json.dumps(payload, default=str),
        verification_notes=verification_notes,
    )
    db.add(req)
    db.flush()

    cert = CertificateRequest(
        request_id=req.id,
        student_id=student.id,
        certificate_type=cert_type,
        purpose=purpose,
        eligibility_verified=True,
    )
    db.add(cert)

    if admin_user:
        approval = Approval(
            request_id=req.id,
            approver_user_id=admin_user.id,
            approver_role="admin",
            decision="Pending",
        )
        db.add(approval)

    db.flush()
    return req, admin_user


def generate_certificate_pdf(cert: CertificateRequest, student: Student, student_user: User, dept: Department, issuer_name: str) -> Path:
    """Generate an official PDF certificate ONLY after authorized administrator approval."""
    CERTIFICATES_DIR.mkdir(parents=True, exist_ok=True)
    pdf_path = CERTIFICATES_DIR / f"{cert.certificate_number}.pdf"

    c = canvas.Canvas(str(pdf_path), pagesize=A4)
    width, height = A4

    # Clean institutional border
    c.setStrokeColorRGB(0.06, 0.09, 0.16)
    c.setLineWidth(2)
    c.rect(40, 40, width - 80, height - 80)

    c.setFont("Helvetica-Bold", 20)
    c.drawCentredString(width / 2, height - 110, "CAMPUSFLOW INSTITUTE OF ENGINEERING")
    c.setFont("Helvetica", 11)
    c.drawCentredString(width / 2, height - 132, "Office of the Registrar & Student Services")

    c.setLineWidth(1)
    c.line(80, height - 150, width - 80, height - 150)

    c.setFont("Helvetica-Bold", 16)
    c.drawCentredString(width / 2, height - 195, cert.certificate_type.upper())

    c.setFont("Helvetica", 11)
    c.drawString(80, height - 240, f"Certificate Serial No: {cert.certificate_number}")
    issued_str = (cert.issued_at or datetime.now(timezone.utc)).strftime("%Y-%m-%d")
    c.drawRightString(width - 80, height - 240, f"Date of Issue: {issued_str}")

    body_lines = [
        f"This is to certify that {student_user.full_name} (Roll Number: {student.roll_number})",
        f"is a bona fide student enrolled in Semester {student.semester} of the Department of",
        f"{dept.name} during the Academic Year {student.academic_year}.",
        "",
        f"Enrollment Status: {student.enrollment_status.upper()}",
        f"Fee Clearance Verified: {'YES' if student.fee_clear else 'NO'}",
        f"Purpose of Issuance: {cert.purpose}",
        "",
        "This certificate was verified and issued upon authorized institutional approval.",
    ]

    y = height - 295
    c.setFont("Helvetica", 12)
    for line in body_lines:
        c.drawString(80, y, line)
        y -= 24

    c.setFont("Helvetica-Bold", 11)
    c.drawString(80, 140, f"Authorized Signatory: {issuer_name}")
    c.setFont("Helvetica", 10)
    c.drawString(80, 122, "Administrator, Office of Student Services")

    c.showPage()
    c.save()
    return pdf_path


def execute_human_approval_decision(
    db: Session,
    *,
    request_obj: Request,
    actor_user: User,
    decision: str,
    comment: str | None,
) -> Request:
    """Apply authorized Faculty/Admin approval or rejection decision and update downstream records."""
    now = datetime.now(timezone.utc)
    request_obj.status = decision
    request_obj.updated_at = now

    approval = (
        db.query(Approval)
        .filter(Approval.request_id == request_obj.id, Approval.decision == "Pending")
        .order_by(Approval.id.desc())
        .first()
    )
    if approval:
        approval.decision = decision
        approval.comment = comment
        approval.decided_at = now
        approval.approver_user_id = actor_user.id
    else:
        db.add(
            Approval(
                request_id=request_obj.id,
                approver_user_id=actor_user.id,
                approver_role=actor_user.role,
                decision=decision,
                comment=comment,
                decided_at=now,
            )
        )

    student = db.query(Student).filter(Student.id == request_obj.student_id).first()
    student_user = db.query(User).filter(User.id == student.user_id).first() if student else None

    if request_obj.request_type == "certificate" and decision == "Approved":
        cert = db.query(CertificateRequest).filter(CertificateRequest.request_id == request_obj.id).first()
        if cert and student and student_user:
            year = now.year
            cert.certificate_number = f"CF-CERT-{year}-{request_obj.id:04d}"
            cert.issued_at = now
            cert.issued_by_user_id = actor_user.id
            dept = db.query(Department).filter(Department.id == student.department_id).first()
            generate_certificate_pdf(cert, student, student_user, dept, actor_user.full_name)
            request_obj.status = "Completed"

    if student_user:
        notify_workflow_decision(
            db,
            request_obj=request_obj,
            student_user=student_user,
            decision=decision,
            comment=comment,
        )

    record_audit_event(
        db,
        actor_user_id=actor_user.id,
        actor_role=actor_user.role,
        action=f"request_{decision.lower()}",
        entity_type="request",
        entity_id=request_obj.request_code,
        details={"request_id": request_obj.id, "decision": decision, "comment": comment, "final_status": request_obj.status},
    )
    db.flush()
    return request_obj
