import json
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.agents.audit_agent import record_agent_activity, record_audit_event
from app.agents.knowledge_agent import (
    answer_knowledge_query,
    extract_text_from_file,
    index_document_record,
)
from app.config import UPLOADED_DOCS_DIR
from app.database.session import get_db
from app.models.models import (
    AgentLog,
    Attendance,
    AuditLog,
    Department,
    Faculty,
    InstitutionalDocument,
    Notification,
    Request,
    Student,
    User,
)
from app.schemas.schemas import (
    AgentLogOut,
    AttendanceRecordOut,
    AttendanceUpdateCreate,
    AuditLogOut,
    InstitutionalDocumentOut,
    KnowledgeQueryRequest,
    NotificationOut,
    UserCreateAdmin,
    UserProfileOut,
)
from app.security.auth import get_current_user, hash_password, require_roles
from app.services.serializers import serialize_user_profile

router = APIRouter(prefix="/api", tags=["Campus Operations"])

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".md", ".txt"}


# --- Attendance ---
@router.get("/attendance", response_model=list[AttendanceRecordOut])
def list_attendance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Attendance).options(joinedload(Attendance.student).joinedload(Student.user))
    if current_user.role == "student":
        stu = db.query(Student).filter(Student.user_id == current_user.id).first()
        if not stu:
            return []
        query = query.filter(Attendance.student_id == stu.id)
    elif current_user.role == "faculty":
        fac = db.query(Faculty).filter(Faculty.user_id == current_user.id).first()
        if not fac:
            return []
        query = query.join(Student, Attendance.student_id == Student.id).filter(Student.department_id == fac.department_id)

    rows = query.order_by(Attendance.student_id.asc(), Attendance.course_code.asc()).all()
    return [
        AttendanceRecordOut(
            id=r.id,
            student_id=r.student_id,
            student_name=r.student.user.full_name if r.student and r.student.user else None,
            roll_number=r.student.roll_number if r.student else None,
            course_code=r.course_code,
            course_name=r.course_name,
            semester=r.semester,
            total_classes=r.total_classes,
            attended_classes=r.attended_classes,
            percentage=r.percentage,
            updated_at=r.updated_at,
        )
        for r in rows
    ]


@router.post("/attendance", response_model=AttendanceRecordOut)
def upsert_attendance(
    payload: AttendanceUpdateCreate,
    current_user: User = Depends(require_roles(["faculty", "admin"])),
    db: Session = Depends(get_db),
):
    if payload.attended_classes > payload.total_classes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="attended_classes cannot exceed total_classes.")
    student = db.query(Student).options(joinedload(Student.user)).filter(Student.id == payload.student_id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")

    if current_user.role == "faculty":
        fac = db.query(Faculty).filter(Faculty.user_id == current_user.id).first()
        if not fac or student.department_id != fac.department_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Faculty can only manage attendance in their department.")

    pct = round((payload.attended_classes / payload.total_classes) * 100.0, 1) if payload.total_classes > 0 else 0.0
    record = (
        db.query(Attendance)
        .filter(
            Attendance.student_id == payload.student_id,
            Attendance.course_code == payload.course_code.upper(),
            Attendance.semester == payload.semester,
        )
        .first()
    )
    if record:
        record.course_name = payload.course_name
        record.total_classes = payload.total_classes
        record.attended_classes = payload.attended_classes
        record.percentage = pct
    else:
        record = Attendance(
            student_id=payload.student_id,
            course_code=payload.course_code.upper(),
            course_name=payload.course_name,
            semester=payload.semester,
            total_classes=payload.total_classes,
            attended_classes=payload.attended_classes,
            percentage=pct,
        )
        db.add(record)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="attendance_updated",
        entity_type="attendance",
        entity_id=f"{student.roll_number}:{payload.course_code.upper()}",
        details={"percentage": pct},
    )
    db.commit()
    db.refresh(record)
    return AttendanceRecordOut(
        id=record.id,
        student_id=record.student_id,
        student_name=student.user.full_name if student.user else None,
        roll_number=student.roll_number,
        course_code=record.course_code,
        course_name=record.course_name,
        semester=record.semester,
        total_classes=record.total_classes,
        attended_classes=record.attended_classes,
        percentage=record.percentage,
        updated_at=record.updated_at,
    )


@router.get("/students", response_model=list[dict])
def list_students_directory(
    current_user: User = Depends(require_roles(["faculty", "admin"])),
    db: Session = Depends(get_db),
):
    query = db.query(Student).options(joinedload(Student.user), joinedload(Student.department))
    if current_user.role == "faculty":
        fac = db.query(Faculty).filter(Faculty.user_id == current_user.id).first()
        if not fac:
            return []
        query = query.filter(Student.department_id == fac.department_id)
    rows = query.order_by(Student.roll_number.asc()).all()
    return [
        {
            "id": s.id,
            "roll_number": s.roll_number,
            "full_name": s.user.full_name if s.user else "",
            "department_name": s.department.name if s.department else "",
            "semester": s.semester,
        }
        for s in rows
    ]


# --- Notifications ---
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
    notif = db.query(Notification).filter(Notification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if notif.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot modify another user's notification")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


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


# --- Institutional Knowledge Base (RAG) ---
@router.get("/knowledge-base", response_model=list[InstitutionalDocumentOut])
def list_knowledge_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    docs = db.query(InstitutionalDocument).order_by(InstitutionalDocument.created_at.desc()).all()
    result = []
    for d in docs:
        chunks = json.loads(d.chunks_json or "[]")
        result.append(
            InstitutionalDocumentOut(
                id=d.id,
                title=d.title,
                doc_code=d.doc_code,
                category=d.category,
                filename=d.filename,
                file_type=d.file_type,
                chunk_count=len(chunks),
                indexed_at=d.indexed_at,
                created_at=d.created_at,
            )
        )
    return result


@router.post("/knowledge-base/query")
def query_knowledge_base(
    payload: KnowledgeQueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    res = answer_knowledge_query(db, payload.question)
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Knowledge Retrieval Agent",
        action="direct_rag_query",
        user_id=current_user.id,
        input_summary=payload.question,
        output_summary=f"found={res['found']}, sources={len(res['sources'])}",
        status="success" if res["found"] else "warning",
        execution_mode=res["execution_mode"],
        duration_ms=res["duration_ms"],
    )
    db.commit()
    return res


@router.post("/knowledge-base/upload", response_model=InstitutionalDocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_knowledge_document(
    title: str = Form(...),
    doc_code: str = Form(...),
    category: str = Form("Policy"),
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    safe_name = Path(file.filename or "document.txt").name
    suffix = Path(safe_name).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{suffix}'. Allowed: .pdf, .md, .txt",
        )

    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File exceeds 5 MB upload limit.")
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    UPLOADED_DOCS_DIR.mkdir(parents=True, exist_ok=True)
    dest_path = UPLOADED_DOCS_DIR / f"{uuid.uuid4().hex[:8]}_{safe_name}"
    dest_path.write_bytes(raw_bytes)

    content_text = extract_text_from_file(dest_path)
    if not content_text.strip():
        dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Could not extract readable text from file.")

    doc = index_document_record(
        db,
        title=title.strip(),
        doc_code=doc_code.strip().upper(),
        category=category.strip(),
        filename=safe_name,
        file_path=str(dest_path),
        file_type=suffix.lstrip("."),
        content_text=content_text,
        uploaded_by_user_id=current_user.id,
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="knowledge_document_uploaded",
        entity_type="institutional_document",
        entity_id=doc.doc_code,
        details={"title": doc.title, "filename": safe_name},
    )
    db.commit()
    chunks = json.loads(doc.chunks_json or "[]")
    return InstitutionalDocumentOut(
        id=doc.id,
        title=doc.title,
        doc_code=doc.doc_code,
        category=doc.category,
        filename=doc.filename,
        file_type=doc.file_type,
        chunk_count=len(chunks),
        indexed_at=doc.indexed_at,
        created_at=doc.created_at,
    )


# --- Monitoring & Admin ---
@router.get("/monitoring/agent-logs", response_model=list[AgentLogOut])
def list_agent_logs(
    limit: int = 100,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(AgentLog)
    if current_user.role == "student":
        query = query.filter(AgentLog.user_id == current_user.id)
    return query.order_by(AgentLog.created_at.desc()).limit(min(limit, 200)).all()


@router.get("/monitoring/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = 100,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 200)).all()
    user_map = {u.id: u.full_name for u in db.query(User).all()}
    return [
        AuditLogOut(
            id=r.id,
            actor_user_id=r.actor_user_id,
            actor_name=user_map.get(r.actor_user_id) if r.actor_user_id else "System",
            actor_role=r.actor_role,
            action=r.action,
            entity_type=r.entity_type,
            entity_id=r.entity_id,
            details_json=r.details_json,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/departments")
def list_departments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    depts = db.query(Department).order_by(Department.name.asc()).all()
    return [
        {"id": d.id, "code": d.code, "name": d.name, "category": d.category, "head_name": d.head_name}
        for d in depts
    ]


@router.get("/admin/overview")
def admin_overview(
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    total_requests = db.query(Request).count()
    pending_requests = db.query(Request).filter(Request.status.in_(["Submitted", "Under Verification", "Pending Approval"])).count()
    approved_or_completed = db.query(Request).filter(Request.status.in_(["Approved", "Completed"])).count()
    rejected_requests = db.query(Request).filter(Request.status == "Rejected").count()
    open_complaints = db.query(Request).filter(Request.request_type == "complaint", Request.status.in_(["Submitted", "Under Verification", "Pending Approval"])).count()
    pending_certificates = db.query(Request).filter(Request.request_type == "certificate", Request.status.in_(["Submitted", "Under Verification", "Pending Approval"])).count()
    total_users = db.query(User).count()
    total_documents = db.query(InstitutionalDocument).count()
    total_agent_runs = db.query(AgentLog).count()

    return {
        "total_requests": total_requests,
        "pending_requests": pending_requests,
        "approved_or_completed": approved_or_completed,
        "rejected_requests": rejected_requests,
        "open_complaints": open_complaints,
        "pending_certificates": pending_certificates,
        "total_users": total_users,
        "total_documents": total_documents,
        "total_agent_runs": total_agent_runs,
    }


@router.get("/admin/users", response_model=list[UserProfileOut])
def admin_list_users(
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.id.asc()).all()
    return [serialize_user_profile(db, u) for u in users]


@router.post("/admin/users", response_model=UserProfileOut, status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: UserCreateAdmin,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered.")

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
    )
    db.add(user)
    db.flush()

    dept = (
        db.query(Department).filter(Department.id == payload.department_id).first()
        if payload.department_id
        else db.query(Department).filter(Department.category == "academic").first()
    )

    if payload.role == "student":
        roll = (payload.roll_number or f"26STU{user.id:03d}").upper()
        if db.query(Student).filter(Student.roll_number == roll).first():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Roll number already exists.")
        advisor = db.query(Faculty).filter(Faculty.department_id == dept.id).first() if dept else None
        db.add(
            Student(
                user_id=user.id,
                roll_number=roll,
                department_id=dept.id,
                advisor_faculty_id=advisor.id if advisor else None,
                semester=payload.semester or 1,
            )
        )
    elif payload.role == "faculty":
        emp = (payload.employee_id or f"FAC-{user.id:03d}").upper()
        if db.query(Faculty).filter(Faculty.employee_id == emp).first():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Employee ID already exists.")
        db.add(
            Faculty(
                user_id=user.id,
                employee_id=emp,
                department_id=dept.id,
                designation=payload.designation or "Assistant Professor",
            )
        )

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="user_created",
        entity_type="user",
        entity_id=str(user.id),
        details={"email": email, "role": payload.role},
    )
    db.commit()
    return serialize_user_profile(db, user)
