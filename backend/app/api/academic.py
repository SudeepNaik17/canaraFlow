import csv
import io
import json
import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.academic_agents import (
    compute_department_student_profiles,
    compute_student_academic_profile,
    run_academic_management_agent_validate_marks,
    run_administration_agent_validate_students,
    run_performance_monitoring_agent,
)
from app.agents.audit_agent import record_agent_activity
from app.database.session import get_db
from app.models.models import (
    BulkUploadHistory,
    Course,
    StudentAttendance,
    StudentCourseEnrollment,
    StudentMark,
    User,
    VALID_DEPARTMENTS,
)
from app.schemas.schemas import UserProfileOut
from app.security.auth import hash_password, require_roles
from app.services.routing import create_notification, record_audit_event

router = APIRouter(prefix="/api", tags=["Academic & Bulk Management"])


class BulkStudentConfirmRow(BaseModel):
    student_name: str
    usn: str
    email: str
    password: str
    department_code: str
    semester: int = 1


class BulkStudentConfirmRequest(BaseModel):
    filename: str
    rows: list[BulkStudentConfirmRow]


class BulkMarksConfirmRow(BaseModel):
    student_user_id: int
    usn: str
    marks_obtained: float
    maximum_marks: float


class BulkMarksConfirmRequest(BaseModel):
    filename: str
    academic_year: str
    semester: int
    course_id: int
    assessment_type: str
    rows: list[BulkMarksConfirmRow]


class MarkCorrectionRequest(BaseModel):
    marks_obtained: float = Field(ge=0)
    reason: str = Field(min_length=3, max_length=500)


class AdminCreateUserRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    role: str = Field(pattern="^(student|faculty|hod)$")
    department_code: str
    usn: Optional[str] = None
    faculty_id: Optional[str] = None
    designation: Optional[str] = None
    semester: Optional[int] = Field(default=1, ge=1, le=8)


# ==============================================================================
# 0. ADMINISTRATION — Individual Login Account Management (Create & Delete)
# ==============================================================================
@router.get("/admin/users", response_model=list[UserProfileOut])
def admin_list_users(
    role: Optional[str] = None,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if role:
        query = query.filter(User.role == role)
    users = query.order_by(User.role.asc(), User.full_name.asc()).all()
    return [UserProfileOut.model_validate(u) for u in users]


@router.post("/admin/users", response_model=UserProfileOut, status_code=status.HTTP_201_CREATED)
def admin_create_individual_user(
    payload: AdminCreateUserRequest,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    dept = payload.department_code.strip().upper()
    if dept not in VALID_DEPARTMENTS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Department must be CSE, AIML, IS, or EC.")

    email = payload.email.strip().lower()
    usn = payload.usn.strip().upper() if payload.usn else None
    fac_id = payload.faculty_id.strip().upper() if payload.faculty_id else None

    if payload.role == "student" and not usn:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="USN is required for Student accounts.")
    if payload.role in ("faculty", "hod") and not fac_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Faculty ID is required for Faculty and HOD accounts.")

    username = usn if payload.role == "student" else fac_id

    dup = (
        db.query(User)
        .filter(
            (User.email == email)
            | (User.username == username)
            | (User.usn == usn if usn else False)
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email, username, or USN/ID already exists.",
        )

    designation = payload.designation.strip() if payload.designation else None
    if payload.role == "faculty" and not designation:
        designation = "Assistant Professor"
    elif payload.role == "hod" and not designation:
        designation = f"Professor & Head of Department ({dept})"

    user = User(
        email=email,
        username=username,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        department_code=dept,
        usn=usn if payload.role == "student" else None,
        faculty_id=fac_id if payload.role in ("faculty", "hod") else None,
        designation=designation if payload.role in ("faculty", "hod") else None,
        semester=payload.semester if payload.role == "student" else None,
        must_change_password=True,
        is_active=True,
    )
    db.add(user)
    db.flush()

    dept_courses = db.query(Course).filter(Course.department_code == dept, Course.semester == (user.semester or 1)).all()
    if dept_courses:
        db.add_all([StudentCourseEnrollment(student_user_id=user.id, course_id=c.id, academic_year="2026-2027") for c in dept_courses])
        db.flush()

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="individual_user_created",
        entity_type="user",
        entity_id=user.email,
        details={"role": user.role, "department": user.department_code, "identifier": username},
    )
    db.commit()
    db.refresh(user)
    return UserProfileOut.model_validate(user)


@router.delete("/admin/users/{user_id}")
def admin_delete_user(
    user_id: int,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User account not found.")
    if target.id == current_user.id or target.role == "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts cannot be deleted from this panel.",
        )

    deleted_info = {
        "id": target.id,
        "email": target.email,
        "full_name": target.full_name,
        "role": target.role,
        "department_code": target.department_code,
    }
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="individual_user_deleted",
        entity_type="user",
        entity_id=target.email,
        details=deleted_info,
    )
    db.delete(target)
    db.commit()
    return {"status": "deleted", "deleted_user": deleted_info}


# ==============================================================================
# 1. ADMINISTRATION — Bulk Student Account Creation
# ==============================================================================
@router.post("/admin/students/bulk-preview")
async def preview_bulk_students(
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded CSV file is empty.")
    return run_administration_agent_validate_students(
        db,
        csv_bytes=raw,
        filename=file.filename or "students.csv",
        actor_user=current_user,
    )


@router.post("/admin/students/bulk-confirm", status_code=status.HTTP_201_CREATED)
def confirm_bulk_students(
    payload: BulkStudentConfirmRequest,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    created_list: list[dict[str, Any]] = []
    failed_list: list[dict[str, Any]] = []

    # Batch-check existing emails/USNs/usernames in a single query (eliminates N+1)
    candidate_emails = [r.email.strip().lower() for r in payload.rows]
    candidate_usns = [r.usn.strip().upper() for r in payload.rows]
    existing_rows = (
        db.query(User.email, User.usn, User.username)
        .filter(
            User.email.in_(candidate_emails)
            | User.usn.in_(candidate_usns)
            | User.username.in_(candidate_usns)
        )
        .all()
    )
    existing_emails = {e.lower() for e, _, _ in existing_rows if e}
    existing_usns = {u.upper() for _, u, _ in existing_rows if u}
    existing_usernames = {un.lower() for _, _, un in existing_rows if un}

    new_users: list[User] = []
    for row in payload.rows:
        usn = row.usn.strip().upper()
        email = row.email.strip().lower()
        dept = row.department_code.strip().upper()

        if dept not in VALID_DEPARTMENTS:
            failed_list.append({"usn": usn, "email": email, "reason": f"Invalid department '{dept}'"})
            continue
        if len(row.password) < 6:
            failed_list.append({"usn": usn, "email": email, "reason": "Password shorter than 6 characters"})
            continue
        if email in existing_emails or usn in existing_usns or usn.lower() in existing_usernames:
            failed_list.append({"usn": usn, "email": email, "reason": "Duplicate USN or email already exists"})
            continue

        existing_emails.add(email)
        existing_usns.add(usn)
        existing_usernames.add(usn.lower())

        user = User(
            email=email,
            username=usn,
            password_hash=hash_password(row.password),
            full_name=row.student_name.strip(),
            role="student",
            department_code=dept,
            usn=usn,
            semester=row.semester,
            must_change_password=True,
            is_active=True,
        )
        new_users.append(user)

    if new_users:
        db.add_all(new_users)
        db.flush()
        all_courses = db.query(Course).all()
        course_map: dict[tuple[str, int], list[Course]] = {}
        for c in all_courses:
            course_map.setdefault((c.department_code, c.semester), []).append(c)
        enrollments = []
        for u in new_users:
            for c in course_map.get((u.department_code, u.semester or 1), []):
                enrollments.append(StudentCourseEnrollment(student_user_id=u.id, course_id=c.id, academic_year="2026-2027"))
        if enrollments:
            db.add_all(enrollments)
            db.flush()

    for user in new_users:
        created_list.append(
            {
                "id": user.id,
                "student_name": user.full_name,
                "usn": user.usn,
                "email": user.email,
                "department_code": user.department_code,
            }
        )

    history = BulkUploadHistory(
        upload_type="student_accounts",
        uploaded_by_user_id=current_user.id,
        department_code="ALL",
        filename=payload.filename,
        total_rows=len(payload.rows),
        success_count=len(created_list),
        failed_count=len(failed_list),
        summary_json=json.dumps({"created": created_list, "failed": failed_list}),
        is_published=True,
    )
    db.add(history)

    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Administration Agent",
        action="bulk_create_student_accounts",
        user_id=current_user.id,
        input_summary=f"file={payload.filename}, rows={len(payload.rows)}",
        output_summary=f"Created {len(created_list)} student account(s); {len(failed_list)} failed.",
        status="success" if created_list else "warning",
        duration_ms=5,
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="bulk_students_created",
        entity_type="bulk_upload",
        entity_id=payload.filename,
        details={"created": len(created_list), "failed": len(failed_list)},
    )
    db.commit()

    return {
        "batch_id": history.id,
        "filename": payload.filename,
        "total_rows": len(payload.rows),
        "success_count": len(created_list),
        "failed_count": len(failed_list),
        "created": created_list,
        "failed": failed_list,
    }


@router.get("/admin/students/bulk-history")
def list_bulk_student_history(
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(BulkUploadHistory)
        .filter(BulkUploadHistory.upload_type == "student_accounts")
        .order_by(BulkUploadHistory.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "total_rows": r.total_rows,
            "success_count": r.success_count,
            "failed_count": r.failed_count,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


# ==============================================================================
# 2. HOD — Department Student Management & Performance Analytics
# ==============================================================================
@router.get("/hod/students")
def list_hod_department_students(
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    return compute_department_student_profiles(
        db,
        department_code=current_user.department_code,
        published_only=False,
    )


@router.get("/hod/students/{student_id}")
def get_hod_student_detail(
    student_id: int,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    student = db.query(User).filter(User.id == student_id, User.role == "student").first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")
    if student.department_code != current_user.department_code:
        record_audit_event(
            db,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            action="unauthorized_student_record_access_blocked",
            entity_type="user",
            entity_id=str(student_id),
            details={"hod_dept": current_user.department_code, "student_dept": student.department_code},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="HOD can only access students belonging to their assigned department.",
        )
    return compute_student_academic_profile(db, student=student, published_only=False)


@router.get("/hod/department-analytics")
def get_hod_department_analytics(
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    return run_performance_monitoring_agent(
        db,
        department_code=current_user.department_code,
        actor_user=current_user,
    )


# ==============================================================================
# 3. HOD — Courses, Bulk Marks Upload, Preview, Error CSV, Publish & Correction
# ==============================================================================
@router.get("/academic/courses")
def list_courses(
    department_code: Optional[str] = None,
    semester: Optional[int] = None,
    current_user: User = Depends(require_roles(["hod", "admin", "faculty", "student"])),
    db: Session = Depends(get_db),
):
    query = db.query(Course)
    if current_user.role == "hod":
        query = query.filter(Course.department_code == current_user.department_code)
    elif department_code:
        query = query.filter(Course.department_code == department_code.upper())
    if semester is not None:
        query = query.filter(Course.semester == semester)
    courses = query.order_by(Course.semester.asc(), Course.code.asc()).all()
    return [
        {"id": c.id, "code": c.code, "name": c.name, "department_code": c.department_code, "semester": c.semester, "credits": c.credits}
        for c in courses
    ]


@router.post("/hod/marks/preview")
async def preview_hod_marks_csv(
    academic_year: str = Form(...),
    semester: int = Form(...),
    course_id: int = Form(...),
    assessment_type: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded CSV file is empty.")
    return run_academic_management_agent_validate_marks(
        db,
        csv_bytes=raw,
        filename=file.filename or "marks.csv",
        department_code=current_user.department_code,
        academic_year=academic_year,
        semester=semester,
        course_id=course_id,
        assessment_type=assessment_type,
        actor_user=current_user,
    )


@router.post("/hod/marks/error-report")
def download_marks_error_report(
    rows: list[dict[str, Any]],
    current_user: User = Depends(require_roles(["hod"])),
):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Row Number", "USN", "Student Name", "Marks Obtained", "Maximum Marks", "Validation Errors"])
    for r in rows:
        if not r.get("is_valid"):
            writer.writerow(
                [
                    r.get("row_number", ""),
                    r.get("usn", ""),
                    r.get("student_name", ""),
                    r.get("marks_obtained", ""),
                    r.get("maximum_marks", ""),
                    "; ".join(r.get("errors", [])),
                ]
            )
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=marks_validation_errors.csv"},
    )


@router.post("/hod/marks/confirm", status_code=status.HTTP_201_CREATED)
def confirm_hod_marks_upload(
    payload: BulkMarksConfirmRequest,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    course = db.query(Course).filter(Course.id == payload.course_id).first()
    if not course or course.department_code != current_user.department_code or course.semester != payload.semester:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Course does not belong to your department and selected semester.",
        )

    batch = BulkUploadHistory(
        upload_type="student_marks",
        uploaded_by_user_id=current_user.id,
        department_code=current_user.department_code,
        academic_year=payload.academic_year,
        semester=payload.semester,
        course_code=course.code,
        assessment_type=payload.assessment_type,
        filename=payload.filename,
        total_rows=len(payload.rows),
        success_count=0,
        failed_count=0,
        is_published=False,
    )
    db.add(batch)
    db.flush()

    # Batch-load target students & existing marks in 2 queries (eliminates N+1)
    row_student_ids = [r.student_user_id for r in payload.rows]
    students_map = {
        u.id: u
        for u in db.query(User)
        .filter(User.id.in_(row_student_ids), User.role == "student")
        .all()
    }
    existing_mark_ids = {
        m[0]
        for m in db.query(StudentMark.student_user_id)
        .filter(
            StudentMark.student_user_id.in_(row_student_ids),
            StudentMark.academic_year == payload.academic_year,
            StudentMark.semester == payload.semester,
            StudentMark.course_id == course.id,
            StudentMark.assessment_type == payload.assessment_type,
        )
        .all()
    }

    new_marks: list[StudentMark] = []
    failed_items: list[dict[str, Any]] = []
    for row in payload.rows:
        student = students_map.get(row.student_user_id)
        if not student or student.department_code != current_user.department_code:
            failed_items.append({"usn": row.usn, "reason": "Student not in HOD department"})
            continue
        if row.maximum_marks <= 0 or row.marks_obtained < 0 or row.marks_obtained > row.maximum_marks:
            failed_items.append({"usn": row.usn, "reason": "Invalid marks bounds"})
            continue
        if student.id in existing_mark_ids:
            failed_items.append({"usn": row.usn, "reason": "Duplicate marks record already exists"})
            continue

        existing_mark_ids.add(student.id)
        pct = round((row.marks_obtained / row.maximum_marks) * 100.0, 1)
        new_marks.append(
            StudentMark(
                student_user_id=student.id,
                usn=student.usn or row.usn,
                department_code=current_user.department_code,
                academic_year=payload.academic_year,
                semester=payload.semester,
                course_id=course.id,
                course_code=course.code,
                course_name=course.name,
                assessment_type=payload.assessment_type,
                marks_obtained=row.marks_obtained,
                maximum_marks=row.maximum_marks,
                percentage=pct,
                is_published=False,
                uploaded_by_user_id=current_user.id,
                upload_batch_id=batch.id,
            )
        )

    if new_marks:
        db.add_all(new_marks)
    saved_count = len(new_marks)

    batch.success_count = saved_count
    batch.failed_count = len(failed_items)
    batch.summary_json = json.dumps({"failed": failed_items})

    record_agent_activity(
        db,
        trace_id=f"tr-{uuid.uuid4().hex[:12]}",
        agent_name="Academic Management Agent",
        action="confirm_marks_upload",
        user_id=current_user.id,
        input_summary=f"course={course.code}, assessment={payload.assessment_type}",
        output_summary=f"Saved {saved_count} mark(s) in batch #{batch.id} (unpublished); {len(failed_items)} skipped.",
        status="success" if saved_count > 0 else "warning",
        duration_ms=4,
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="marks_uploaded",
        entity_type="bulk_upload",
        entity_id=str(batch.id),
        details={"course": course.code, "assessment": payload.assessment_type, "saved": saved_count},
    )
    db.commit()

    return {
        "batch_id": batch.id,
        "course_code": course.code,
        "assessment_type": payload.assessment_type,
        "saved_count": saved_count,
        "failed_count": len(failed_items),
        "is_published": False,
    }


@router.post("/hod/marks/publish/{batch_id}")
def publish_marks_batch(
    batch_id: int,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    batch = db.query(BulkUploadHistory).filter(BulkUploadHistory.id == batch_id, BulkUploadHistory.upload_type == "student_marks").first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Upload batch not found.")
    if batch.department_code != current_user.department_code:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot publish marks for another department.")

    marks = db.query(StudentMark).filter(StudentMark.upload_batch_id == batch.id).all()
    for m in marks:
        m.is_published = True
        create_notification(
            db,
            user_id=m.student_user_id,
            title=f"Marks Published: {m.course_code} ({m.assessment_type})",
            message=f"Your {m.assessment_type} marks for {m.course_name} ({m.marks_obtained}/{m.maximum_marks}) are now published.",
            notification_type="marks_published",
        )
    batch.is_published = True

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="marks_published",
        entity_type="bulk_upload",
        entity_id=str(batch.id),
        details={"course": batch.course_code, "assessment": batch.assessment_type, "count": len(marks)},
    )
    db.commit()
    return {"batch_id": batch.id, "published_count": len(marks), "is_published": True}


@router.patch("/hod/marks/{mark_id}")
def correct_student_mark(
    mark_id: int,
    payload: MarkCorrectionRequest,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    mark = db.query(StudentMark).filter(StudentMark.id == mark_id).first()
    if not mark:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mark record not found.")
    if mark.department_code != current_user.department_code:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot modify marks outside your department.")
    if payload.marks_obtained > mark.maximum_marks:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Marks obtained cannot exceed maximum marks.")

    old_val = mark.marks_obtained
    mark.marks_obtained = payload.marks_obtained
    mark.percentage = round((payload.marks_obtained / mark.maximum_marks) * 100.0, 1)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="mark_corrected",
        entity_type="student_mark",
        entity_id=str(mark.id),
        details={"usn": mark.usn, "course": mark.course_code, "old": old_val, "new": payload.marks_obtained, "reason": payload.reason},
    )
    db.commit()
    return {"id": mark.id, "marks_obtained": mark.marks_obtained, "percentage": mark.percentage}


@router.get("/hod/marks/history")
def list_hod_marks_history(
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(BulkUploadHistory)
        .filter(
            BulkUploadHistory.upload_type == "student_marks",
            BulkUploadHistory.department_code == current_user.department_code,
        )
        .order_by(BulkUploadHistory.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "academic_year": r.academic_year,
            "semester": r.semester,
            "course_code": r.course_code,
            "assessment_type": r.assessment_type,
            "total_rows": r.total_rows,
            "success_count": r.success_count,
            "failed_count": r.failed_count,
            "is_published": r.is_published,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


# ==============================================================================
# 4. STUDENT — My Academic Performance (Strictly Own + Published Only)
# ==============================================================================
@router.get("/student/academic-performance")
def get_my_academic_performance(
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    return compute_student_academic_profile(db, student=current_user, published_only=True)
