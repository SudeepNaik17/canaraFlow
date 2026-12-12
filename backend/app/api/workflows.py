import time
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.agents.audit_agent import record_agent_activity, record_audit_event
from app.agents.notification_agent import notify_workflow_created, notify_workflow_decision
from app.agents.verification_agent import verify_student_request
from app.agents.workflow_agent import (
    create_certificate_workflow,
    create_complaint_workflow,
    create_leave_workflow,
    execute_human_approval_decision,
    generate_certificate_pdf,
)
from app.config import CERTIFICATES_DIR
from app.database.session import get_db
from app.models.models import (
    CertificateRequest,
    Complaint,
    Department,
    Faculty,
    Request,
    Student,
    User,
)
from app.schemas.schemas import (
    ApprovalActionRequest,
    CertificateSubmissionCreate,
    ComplaintSubmissionCreate,
    ComplaintUpdateRequest,
    LeaveSubmissionCreate,
    RequestOut,
)
from app.security.auth import get_current_user, require_roles
from app.services.serializers import serialize_request

router = APIRouter(prefix="/api/requests", tags=["Workflows"])


def _base_request_query(db: Session):
    return db.query(Request).options(
        joinedload(Request.student).joinedload(Student.user),
        joinedload(Request.department),
        joinedload(Request.assigned_to_user),
        joinedload(Request.leave_application),
        joinedload(Request.complaint),
        joinedload(Request.certificate_request),
        joinedload(Request.approvals),
    )


def _check_request_read_access(db: Session, req: Request, user: User) -> None:
    if user.role == "admin":
        return
    if user.role == "student":
        student = db.query(Student).filter(Student.user_id == user.id).first()
        if not student or req.student_id != student.id:
            record_audit_event(
                db,
                actor_user_id=user.id,
                actor_role=user.role,
                action="unauthorized_record_access_blocked",
                entity_type="request",
                entity_id=req.request_code,
                details={"target_request_id": req.id},
            )
            db.commit()
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Students can only access their own records.")
        return
    if user.role == "faculty":
        fac = db.query(Faculty).filter(Faculty.user_id == user.id).first()
        if req.assigned_to_user_id == user.id:
            return
        if fac and req.request_type == "leave" and req.department_id == fac.department_id:
            return
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Faculty can only access requests assigned to them or their department.",
        )


@router.get("", response_model=list[RequestOut])
def list_requests(
    request_type: str | None = None,
    status_filter: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = _base_request_query(db)
    if current_user.role == "student":
        student = db.query(Student).filter(Student.user_id == current_user.id).first()
        if not student:
            return []
        query = query.filter(Request.student_id == student.id)
    elif current_user.role == "faculty":
        fac = db.query(Faculty).filter(Faculty.user_id == current_user.id).first()
        if fac:
            query = query.filter(
                (Request.assigned_to_user_id == current_user.id)
                | ((Request.request_type == "leave") & (Request.department_id == fac.department_id))
            )
        else:
            query = query.filter(Request.assigned_to_user_id == current_user.id)

    if request_type:
        query = query.filter(Request.request_type == request_type)
    if status_filter:
        query = query.filter(Request.status == status_filter)

    rows = query.order_by(Request.created_at.desc()).all()
    return [serialize_request(r) for r in rows]


@router.get("/{request_id}", response_model=RequestOut)
def get_request_detail(
    request_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = _base_request_query(db).filter(Request.id == request_id).first()
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
    _check_request_read_access(db, req, current_user)
    return serialize_request(req)


@router.post("/leave", response_model=RequestOut, status_code=status.HTTP_201_CREATED)
def submit_leave_request(
    payload: LeaveSubmissionCreate,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    t0 = time.perf_counter()
    ver = verify_student_request(
        db,
        current_user=current_user,
        intent="leave_application",
        payload=payload.model_dump(),
    )
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Verification Agent",
        action="verify_leave_form",
        user_id=current_user.id,
        input_summary=f"{payload.leave_type} {payload.start_date}..{payload.end_date}",
        output_summary=f"valid={ver.is_valid}, errors={ver.errors}, warnings={ver.warnings}",
        status="success" if ver.is_valid else "warning",
        duration_ms=ver.duration_ms,
    )
    if not ver.is_valid:
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="; ".join(ver.errors))

    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    notes = "; ".join(ver.warnings) if ver.warnings else "All verification checks passed."
    req, assignee = create_leave_workflow(db, student=student, payload=payload.model_dump(), verification_notes=notes)
    notify_workflow_created(db, request_obj=req, student_user=current_user, assignee_user=assignee)
    record_agent_activity(
        db,
        trace_id=trace_id,
        request_id=req.id,
        agent_name="Workflow Orchestration Agent",
        action="create_leave_task",
        user_id=current_user.id,
        output_summary=f"Created {req.request_code} assigned to {assignee.full_name if assignee else 'Department'}",
        status="success",
        duration_ms=int((time.perf_counter() - t0) * 1000),
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="leave_request_submitted",
        entity_type="request",
        entity_id=req.request_code,
        details={"request_id": req.id, "trace_id": trace_id},
    )
    db.commit()
    return serialize_request(_base_request_query(db).filter(Request.id == req.id).first())


@router.post("/complaint", response_model=RequestOut, status_code=status.HTTP_201_CREATED)
def submit_complaint_request(
    payload: ComplaintSubmissionCreate,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    t0 = time.perf_counter()
    ver = verify_student_request(
        db,
        current_user=current_user,
        intent="complaint_registration",
        payload=payload.model_dump(),
    )
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Verification Agent",
        action="verify_complaint_form",
        user_id=current_user.id,
        output_summary=f"valid={ver.is_valid}",
        status="success" if ver.is_valid else "warning",
        duration_ms=ver.duration_ms,
    )
    if not ver.is_valid:
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="; ".join(ver.errors))

    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    req, assignee = create_complaint_workflow(
        db,
        student=student,
        payload=payload.model_dump(),
        verification_notes="Authenticated student identity and complaint payload verified.",
    )
    notify_workflow_created(db, request_obj=req, student_user=current_user, assignee_user=assignee)
    record_agent_activity(
        db,
        trace_id=trace_id,
        request_id=req.id,
        agent_name="Workflow Orchestration Agent",
        action="create_complaint_ticket",
        user_id=current_user.id,
        output_summary=f"Created {req.request_code} priority={req.priority}",
        status="success",
        duration_ms=int((time.perf_counter() - t0) * 1000),
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="complaint_request_submitted",
        entity_type="request",
        entity_id=req.request_code,
        details={"request_id": req.id, "priority": req.priority, "trace_id": trace_id},
    )
    db.commit()
    return serialize_request(_base_request_query(db).filter(Request.id == req.id).first())


@router.post("/certificate", response_model=RequestOut, status_code=status.HTTP_201_CREATED)
def submit_certificate_request(
    payload: CertificateSubmissionCreate,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    t0 = time.perf_counter()
    ver = verify_student_request(
        db,
        current_user=current_user,
        intent="certificate_request",
        payload=payload.model_dump(),
    )
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Verification Agent",
        action="verify_certificate_eligibility",
        user_id=current_user.id,
        output_summary=f"valid={ver.is_valid}, errors={ver.errors}",
        status="success" if ver.is_valid else "warning",
        duration_ms=ver.duration_ms,
    )
    if not ver.is_valid:
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="; ".join(ver.errors))

    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    req, assignee = create_certificate_workflow(
        db,
        student=student,
        payload=payload.model_dump(),
        verification_notes="Student enrollment and institutional clearance verified.",
    )
    notify_workflow_created(db, request_obj=req, student_user=current_user, assignee_user=assignee)
    record_agent_activity(
        db,
        trace_id=trace_id,
        request_id=req.id,
        agent_name="Workflow Orchestration Agent",
        action="create_certificate_task",
        user_id=current_user.id,
        output_summary=f"Created {req.request_code} awaiting authorized Administrator approval",
        status="success",
        duration_ms=int((time.perf_counter() - t0) * 1000),
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="certificate_request_submitted",
        entity_type="request",
        entity_id=req.request_code,
        details={"request_id": req.id, "certificate_type": payload.certificate_type, "trace_id": trace_id},
    )
    db.commit()
    return serialize_request(_base_request_query(db).filter(Request.id == req.id).first())


@router.post("/{request_id}/decision", response_model=RequestOut)
def decide_request(
    request_id: int,
    payload: ApprovalActionRequest,
    current_user: User = Depends(require_roles(["faculty", "admin"])),
    db: Session = Depends(get_db),
):
    req = _base_request_query(db).filter(Request.id == request_id).first()
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")

    # Strict authorization boundaries
    if current_user.role == "faculty":
        if req.request_type != "leave":
            record_audit_event(
                db,
                actor_user_id=current_user.id,
                actor_role=current_user.role,
                action="unauthorized_approval_attempt",
                entity_type="request",
                entity_id=req.request_code,
                details={"reason": "faculty_cannot_approve_non_leave"},
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Faculty can only decide leave applications assigned to them.",
            )
        fac = db.query(Faculty).filter(Faculty.user_id == current_user.id).first()
        is_assigned = req.assigned_to_user_id == current_user.id
        is_dept_match = fac is not None and req.department_id == fac.department_id and req.assigned_to_user_id is None
        if not (is_assigned or is_dept_match):
            record_audit_event(
                db,
                actor_user_id=current_user.id,
                actor_role=current_user.role,
                action="unauthorized_approval_attempt",
                entity_type="request",
                entity_id=req.request_code,
                details={"reason": "request_not_assigned_to_faculty"},
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to approve or reject a request not assigned to you.",
            )

    if req.status in ("Approved", "Rejected", "Completed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request is already finalized with status '{req.status}'.",
        )

    execute_human_approval_decision(
        db,
        request_obj=req,
        actor_user=current_user,
        decision=payload.decision,
        comment=payload.comment,
    )
    db.commit()
    return serialize_request(_base_request_query(db).filter(Request.id == req.id).first())


@router.post("/{request_id}/complaint-update", response_model=RequestOut)
def update_complaint_status(
    request_id: int,
    payload: ComplaintUpdateRequest,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    req = _base_request_query(db).filter(Request.id == request_id).first()
    if not req or req.request_type != "complaint" or not req.complaint:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint request not found")

    now = datetime.now(timezone.utc)
    req.status = payload.status
    req.updated_at = now
    req.complaint.resolution_notes = payload.resolution_notes
    if payload.status in ("Approved", "Rejected", "Completed"):
        req.complaint.resolved_at = now

    student = db.query(Student).filter(Student.id == req.student_id).first()
    student_user = db.query(User).filter(User.id == student.user_id).first() if student else None
    if student_user:
        notify_workflow_decision(
            db,
            request_obj=req,
            student_user=student_user,
            decision=payload.status,
            comment=payload.resolution_notes,
        )

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="complaint_status_updated",
        entity_type="request",
        entity_id=req.request_code,
        details={"status": payload.status, "resolution_notes": payload.resolution_notes},
    )
    db.commit()
    return serialize_request(_base_request_query(db).filter(Request.id == req.id).first())


@router.get("/{request_id}/certificate-download")
def download_certificate(
    request_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = _base_request_query(db).filter(Request.id == request_id).first()
    if not req or req.request_type != "certificate" or not req.certificate_request:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate request not found")

    _check_request_read_access(db, req, current_user)
    cert: CertificateRequest = req.certificate_request
    if req.status != "Completed" or not cert.certificate_number:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Certificate cannot be downloaded before authorized Administrator approval.",
        )

    pdf_path = CERTIFICATES_DIR / f"{cert.certificate_number}.pdf"
    if not pdf_path.exists():
        student = db.query(Student).filter(Student.id == req.student_id).first()
        student_user = db.query(User).filter(User.id == student.user_id).first()
        dept = db.query(Department).filter(Department.id == student.department_id).first()
        issuer = db.query(User).filter(User.id == cert.issued_by_user_id).first()
        generate_certificate_pdf(cert, student, student_user, dept, issuer.full_name if issuer else "Administrator")

    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=f"{cert.certificate_number}.pdf",
    )
