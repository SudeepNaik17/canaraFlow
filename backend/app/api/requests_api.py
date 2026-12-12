import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.config import UPLOADED_DOCS_DIR
from app.database.session import get_db
from app.models.models import AuditLog, GrievanceRequest, Notification, User, VALID_DEPARTMENTS
from app.schemas.schemas import (
    AuditLogOut,
    GrievanceRequestOut,
    NotificationOut,
    RequestHistoryOut,
)
from app.security.auth import get_current_user, require_roles
from app.services.routing import (
    add_request_history,
    create_notification,
    generate_request_code,
    record_audit_event,
    resolve_routing_target,
)

router = APIRouter(prefix="/api", tags=["Grievance & Request Portal"])

ALLOWED_UPLOAD_EXTS = {".pdf", ".png", ".jpg", ".jpeg", ".doc", ".docx", ".txt", ".md"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def _serialize_request(r: GrievanceRequest) -> GrievanceRequestOut:
    return GrievanceRequestOut(
        id=r.id,
        request_code=r.request_code,
        requester_user_id=r.requester_user_id,
        requester_role=r.requester_role,
        requester_name=r.requester_name,
        requester_identifier=r.requester_identifier,
        department_code=r.department_code,
        semester_or_designation=r.semester_or_designation,
        category=r.category,
        sub_type=r.sub_type,
        request_kind=r.request_kind,
        from_date=r.from_date,
        to_date=r.to_date,
        title=r.title,
        description=r.description,
        assigned_authority=r.assigned_authority,
        assigned_department=r.assigned_department,
        assigned_to_user_id=r.assigned_to_user_id,
        assigned_to_name=r.assigned_to_user.full_name if r.assigned_to_user else None,
        status=r.status,
        remarks=r.remarks,
        ai_summary=r.ai_summary,
        supporting_doc_name=r.supporting_doc_name,
        response_doc_name=r.response_doc_name,
        created_at=r.created_at,
        updated_at=r.updated_at,
        history=[RequestHistoryOut.model_validate(h) for h in r.history],
    )


async def _save_optional_upload(file: Optional[UploadFile]) -> tuple[Optional[str], Optional[str]]:
    if not file or not file.filename:
        return None, None
    safe_name = Path(file.filename).name
    suffix = Path(safe_name).suffix.lower()
    if suffix not in ALLOWED_UPLOAD_EXTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{suffix}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTS))}",
        )
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File exceeds 5 MB limit.")
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    UPLOADED_DOCS_DIR.mkdir(parents=True, exist_ok=True)
    dest = UPLOADED_DOCS_DIR / f"{uuid.uuid4().hex[:10]}_{safe_name}"
    dest.write_bytes(content)
    return safe_name, str(dest)


def _check_read_permission(db: Session, req: GrievanceRequest, user: User) -> None:
    if user.role == "admin":
        if req.assigned_authority == "Administration":
            return
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for department-internal HOD requests.")

    if req.requester_user_id == user.id:
        return

    if user.role == "hod":
        if req.assigned_authority == "HOD" and req.assigned_department == user.department_code:
            return
        record_audit_event(
            db,
            actor_user_id=user.id,
            actor_role=user.role,
            action="unauthorized_department_access_blocked",
            entity_type="grievance_request",
            entity_id=req.request_code,
            details={"hod_dept": user.department_code, "req_dept": req.assigned_department},
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="HOD can only access requests routed to their own department.")

    record_audit_event(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        action="unauthorized_record_access_blocked",
        entity_type="grievance_request",
        entity_id=req.request_code,
    )
    db.commit()
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not authorized to access this request.")


@router.post("/requests", response_model=GrievanceRequestOut, status_code=status.HTTP_201_CREATED)
async def submit_request(
    category: str = Form(...),  # leave_permission | fee_issue | document_request | salary_issue
    department_code: str = Form(...),  # CSE | AIML | IS | EC
    sub_type: str = Form(...),
    description: str = Form(...),
    requester_name: Optional[str] = Form(None),
    requester_identifier: Optional[str] = Form(None),
    semester_or_designation: Optional[str] = Form(None),
    request_kind: Optional[str] = Form(None),  # Leave | Permission
    from_date: Optional[str] = Form(None),
    to_date: Optional[str] = Form(None),
    title: Optional[str] = Form(None),
    supporting_doc: Optional[UploadFile] = File(None),
    current_user: User = Depends(require_roles(["student", "faculty", "hod"])),
    db: Session = Depends(get_db),
):
    dept = department_code.strip().upper()
    if dept not in VALID_DEPARTMENTS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Department must be CSE, AIML, IS, or EC.")

    # Validate role-category matrix
    allowed_by_role = {
        "student": {"leave_permission", "fee_issue", "document_request"},
        "faculty": {"leave_permission", "salary_issue"},
        "hod": {"salary_issue"},
    }
    if category not in allowed_by_role[current_user.role]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{current_user.role}' cannot submit '{category}' requests.",
        )

    parsed_from: Optional[date] = None
    parsed_to: Optional[date] = None
    if category == "leave_permission":
        if not from_date or not to_date:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="From Date and To Date are required.")
        try:
            parsed_from = date.fromisoformat(from_date)
            parsed_to = date.fromisoformat(to_date)
        except ValueError:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid date format. Use YYYY-MM-DD.")
        if parsed_to < parsed_from:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="To Date cannot be earlier than From Date.")

    if len(description.strip()) < 5:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please provide at least 5 characters of details.")

    doc_name, doc_path = await _save_optional_upload(supporting_doc)

    # Automatic routing
    authority, target_dept, assignee = resolve_routing_target(
        db,
        requester_role=current_user.role,
        category=category,
        department_code=dept,
    )

    computed_title = (title or "").strip() or (
        f"{request_kind or sub_type} Request ({dept})"
        if category == "leave_permission"
        else f"{sub_type} ({dept})"
    )

    req = GrievanceRequest(
        request_code=generate_request_code(db),
        requester_user_id=current_user.id,
        requester_role=current_user.role,
        requester_name=(requester_name or current_user.full_name).strip(),
        requester_identifier=(
            requester_identifier
            or current_user.usn
            or current_user.faculty_id
            or current_user.username
        ).strip(),
        department_code=dept,
        semester_or_designation=(
            semester_or_designation
            or (f"Semester {current_user.semester}" if current_user.semester else current_user.designation)
        ),
        category=category,
        sub_type=sub_type.strip(),
        request_kind=request_kind,
        from_date=parsed_from,
        to_date=parsed_to,
        title=computed_title,
        description=description.strip(),
        assigned_authority=authority,
        assigned_department=target_dept,
        assigned_to_user_id=assignee.id if assignee else None,
        status="Pending",
        ai_summary=f"AI Triage: {current_user.role.upper()} {sub_type} ({dept}) automatically routed to {authority} ({target_dept}).",
        supporting_doc_name=doc_name,
        supporting_doc_path=doc_path,
    )
    db.add(req)
    db.flush()

    add_request_history(db, request_obj=req, actor=current_user, status="Submitted", remarks="Request submitted by user.")
    add_request_history(
        db,
        request_obj=req,
        actor=current_user,
        status="Pending",
        remarks=f"Automatically assigned to {authority} ({target_dept}).",
    )

    create_notification(
        db,
        user_id=current_user.id,
        title=f"Request Submitted: {req.request_code}",
        message=f"Your request '{req.title}' was submitted and routed to {authority} ({target_dept}).",
        notification_type="request_submitted",
        related_request_id=req.id,
    )
    if assignee:
        create_notification(
            db,
            user_id=assignee.id,
            title=f"New Assigned Request: {req.request_code}",
            message=f"{req.requester_name} ({req.requester_role.upper()}, {dept}) submitted '{req.title}'.",
            notification_type="request_assigned",
            related_request_id=req.id,
        )

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="request_submitted",
        entity_type="grievance_request",
        entity_id=req.request_code,
        details={"category": category, "department": dept, "assigned_authority": authority, "assigned_department": target_dept},
    )
    db.commit()

    saved = (
        db.query(GrievanceRequest)
        .options(joinedload(GrievanceRequest.assigned_to_user), joinedload(GrievanceRequest.history))
        .filter(GrievanceRequest.id == req.id)
        .first()
    )
    return _serialize_request(saved)


@router.get("/requests", response_model=list[GrievanceRequestOut])
def list_requests(
    scope: Optional[str] = None,  # mine | assigned | all
    category: Optional[str] = None,
    department_code: Optional[str] = None,
    status_filter: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(GrievanceRequest).options(
        joinedload(GrievanceRequest.assigned_to_user),
        joinedload(GrievanceRequest.history),
    )

    if current_user.role in ("student", "faculty"):
        query = query.filter(GrievanceRequest.requester_user_id == current_user.id)
    elif current_user.role == "hod":
        if scope == "mine":
            query = query.filter(GrievanceRequest.requester_user_id == current_user.id)
        else:
            query = query.filter(
                (
                    (GrievanceRequest.assigned_authority == "HOD")
                    & (GrievanceRequest.assigned_department == current_user.department_code)
                )
                | (GrievanceRequest.requester_user_id == current_user.id)
            )
    elif current_user.role == "admin":
        query = query.filter(GrievanceRequest.assigned_authority == "Administration")

    if category:
        query = query.filter(GrievanceRequest.category == category)
    if department_code:
        query = query.filter(GrievanceRequest.department_code == department_code.upper())
    if status_filter:
        query = query.filter(GrievanceRequest.status == status_filter)
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from).replace(tzinfo=timezone.utc)
            query = query.filter(GrievanceRequest.created_at >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to).replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
            query = query.filter(GrievanceRequest.created_at <= dt_to)
        except ValueError:
            pass

    rows = query.order_by(GrievanceRequest.created_at.desc()).all()
    return [_serialize_request(r) for r in rows]


@router.get("/requests/{request_id}", response_model=GrievanceRequestOut)
def get_request_detail(
    request_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = (
        db.query(GrievanceRequest)
        .options(joinedload(GrievanceRequest.assigned_to_user), joinedload(GrievanceRequest.history))
        .filter(GrievanceRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")
    _check_read_permission(db, req, current_user)
    return _serialize_request(req)


@router.post("/requests/{request_id}/decision", response_model=GrievanceRequestOut)
async def decide_or_update_request(
    request_id: int,
    new_status: str = Form(...),  # In Progress | Approved | Rejected | Completed
    remarks: str = Form(""),
    response_doc: Optional[UploadFile] = File(None),
    current_user: User = Depends(require_roles(["hod", "admin"])),
    db: Session = Depends(get_db),
):
    req = (
        db.query(GrievanceRequest)
        .options(joinedload(GrievanceRequest.assigned_to_user), joinedload(GrievanceRequest.history))
        .filter(GrievanceRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")

    if current_user.role == "hod":
        if req.assigned_authority != "HOD" or req.assigned_department != current_user.department_code:
            record_audit_event(
                db,
                actor_user_id=current_user.id,
                actor_role=current_user.role,
                action="unauthorized_hod_decision_blocked",
                entity_type="grievance_request",
                entity_id=req.request_code,
                details={"hod_dept": current_user.department_code, "req_dept": req.assigned_department},
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="HOD can only approve or reject requests routed to their own department.",
            )
        if new_status not in ("Approved", "Rejected", "In Progress"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="HOD decision must be Approved, Rejected, or In Progress.")

    if current_user.role == "admin":
        if req.assigned_authority != "Administration":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administration can only manage requests routed to Administration.",
            )
        if new_status not in ("In Progress", "Approved", "Rejected", "Completed"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid status transition.")

    resp_doc_name, resp_doc_path = await _save_optional_upload(response_doc)
    if resp_doc_name and resp_doc_path:
        req.response_doc_name = resp_doc_name
        req.response_doc_path = resp_doc_path

    req.status = new_status
    req.remarks = remarks.strip() or req.remarks
    req.updated_at = datetime.now(timezone.utc)

    add_request_history(
        db,
        request_obj=req,
        actor=current_user,
        status=new_status,
        remarks=remarks.strip() or f"Status updated to {new_status}.",
    )

    remark_note = f" Remarks: {remarks.strip()}" if remarks.strip() else ""
    create_notification(
        db,
        user_id=req.requester_user_id,
        title=f"Request {new_status}: {req.request_code}",
        message=f"Your request '{req.title}' was updated to '{new_status}' by {current_user.full_name} ({current_user.role.upper()}).{remark_note}",
        notification_type="status_update",
        related_request_id=req.id,
    )

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action=f"request_{new_status.lower().replace(' ', '_')}",
        entity_type="grievance_request",
        entity_id=req.request_code,
        details={"remarks": remarks.strip(), "response_doc": resp_doc_name},
    )
    db.commit()

    refreshed = (
        db.query(GrievanceRequest)
        .options(joinedload(GrievanceRequest.assigned_to_user), joinedload(GrievanceRequest.history))
        .filter(GrievanceRequest.id == req.id)
        .first()
    )
    return _serialize_request(refreshed)


@router.get("/requests/{request_id}/download/{doc_kind}")
def download_request_document(
    request_id: int,
    doc_kind: str,  # supporting | response
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = db.query(GrievanceRequest).filter(GrievanceRequest.id == request_id).first()
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")
    _check_read_permission(db, req, current_user)

    if doc_kind == "supporting":
        path_str, name = req.supporting_doc_path, req.supporting_doc_name
    elif doc_kind == "response":
        path_str, name = req.response_doc_path, req.response_doc_name
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid document kind.")

    if not path_str or not Path(path_str).exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not available.")
    return FileResponse(path=path_str, filename=name or Path(path_str).name)


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )


@router.post("/notifications/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    n = db.query(Notification).filter(Notification.id == notification_id).first()
    if not n:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    if n.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden.")
    n.is_read = True
    db.commit()
    db.refresh(n)
    return n


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(Notification.user_id == current_user.id, Notification.is_read.is_(False)).update(
        {"is_read": True}
    )
    db.commit()
    return {"status": "ok"}


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()
