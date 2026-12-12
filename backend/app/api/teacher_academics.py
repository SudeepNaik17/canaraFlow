from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import (
    AttendanceLog,
    Course,
    StudentAttendance,
    StudentCourseEnrollment,
    StudentMark,
    TeacherCourseAssignment,
    User,
)
from app.security.auth import require_roles
from app.services.routing import create_notification, record_audit_event

router = APIRouter(prefix="/api", tags=["Teacher & Student Academics"])


class AttendanceEntryInput(BaseModel):
    student_user_id: int
    status: str = Field(pattern="^(Present|Absent|On Duty)$")


class SaveCourseAttendanceRequest(BaseModel):
    attendance_date: date
    records: list[AttendanceEntryInput]


class MarkEntryInput(BaseModel):
    student_user_id: int
    marks_obtained: float = Field(ge=0)


class SaveCourseMarksRequest(BaseModel):
    academic_year: str = Field(default="2026-2027", min_length=4, max_length=32)
    assessment_type: str = Field(min_length=2, max_length=64)
    maximum_marks: float = Field(gt=0)
    records: list[MarkEntryInput]


def _verify_teacher_course(db: Session, teacher: User, course_id: int) -> Course:
    course = db.query(Course).filter(Course.id == course_id).first()
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found.")
    assigned = (
        db.query(TeacherCourseAssignment)
        .filter(
            TeacherCourseAssignment.teacher_user_id == teacher.id,
            TeacherCourseAssignment.course_id == course_id,
        )
        .first()
    )
    if not assigned:
        record_audit_event(
            db,
            actor_user_id=teacher.id,
            actor_role=teacher.role,
            action="unauthorized_course_access_blocked",
            entity_type="course",
            entity_id=course.code,
            details={"teacher_dept": teacher.department_code, "course_id": course_id},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to manage this course.",
        )
    return course


def _get_enrolled_students(db: Session, course_id: int) -> list[User]:
    return (
        db.query(User)
        .join(StudentCourseEnrollment, StudentCourseEnrollment.student_user_id == User.id)
        .filter(
            StudentCourseEnrollment.course_id == course_id,
            User.role == "student",
            User.is_active.is_(True),
        )
        .order_by(User.usn.asc())
        .all()
    )


def _sync_student_attendance_summary(db: Session, course: Course, student_ids: list[int]) -> None:
    """Batch-recalculate StudentAttendance summary rows from AttendanceLog."""
    if not student_ids:
        return
    all_logs = (
        db.query(AttendanceLog)
        .filter(AttendanceLog.course_id == course.id, AttendanceLog.student_user_id.in_(student_ids))
        .all()
    )
    logs_by_student: dict[int, list[AttendanceLog]] = {}
    for log in all_logs:
        logs_by_student.setdefault(log.student_user_id, []).append(log)

    existing_summaries = {
        s.student_user_id: s
        for s in db.query(StudentAttendance)
        .filter(
            StudentAttendance.student_user_id.in_(student_ids),
            StudentAttendance.course_code == course.code,
            StudentAttendance.semester == course.semester,
        )
        .all()
    }

    for sid in student_ids:
        s_logs = logs_by_student.get(sid, [])
        total = len(s_logs)
        attended = sum(1 for l in s_logs if l.status in ("Present", "On Duty"))
        pct = round((attended / total) * 100.0, 1) if total > 0 else 0.0
        summary = existing_summaries.get(sid)
        if summary:
            summary.total_classes = total
            summary.attended_classes = attended
            summary.percentage = pct
        else:
            db.add(
                StudentAttendance(
                    student_user_id=sid,
                    course_code=course.code,
                    course_name=course.name,
                    semester=course.semester,
                    total_classes=total,
                    attended_classes=attended,
                    percentage=pct,
                )
            )


# ==============================================================================
# FACULTY — Assigned Courses, Attendance Management & Marks Management
# ==============================================================================
@router.get("/faculty/assigned-courses")
def list_faculty_assigned_courses(
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    courses = (
        db.query(Course)
        .join(TeacherCourseAssignment, TeacherCourseAssignment.course_id == Course.id)
        .filter(TeacherCourseAssignment.teacher_user_id == current_user.id)
        .order_by(Course.semester.asc(), Course.code.asc())
        .all()
    )
    return [
        {
            "id": c.id,
            "code": c.code,
            "name": c.name,
            "department_code": c.department_code,
            "semester": c.semester,
            "credits": c.credits,
        }
        for c in courses
    ]


@router.get("/faculty/courses/{course_id}/attendance")
def get_course_attendance(
    course_id: int,
    attendance_date: Optional[date] = None,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    course = _verify_teacher_course(db, current_user, course_id)
    target_date = attendance_date or date.today()
    students = _get_enrolled_students(db, course_id)
    student_ids = [s.id for s in students]

    day_logs = (
        {
            l.student_user_id: l
            for l in db.query(AttendanceLog)
            .filter(
                AttendanceLog.course_id == course_id,
                AttendanceLog.attendance_date == target_date,
                AttendanceLog.student_user_id.in_(student_ids),
            )
            .all()
        }
        if student_ids
        else {}
    )

    all_logs = (
        db.query(AttendanceLog)
        .filter(AttendanceLog.course_id == course_id, AttendanceLog.student_user_id.in_(student_ids))
        .all()
        if student_ids
        else []
    )
    distinct_dates = sorted({l.attendance_date.isoformat() for l in all_logs}, reverse=True)

    counts_by_student: dict[int, dict[str, int]] = {}
    for l in all_logs:
        bucket = counts_by_student.setdefault(l.student_user_id, {"total": 0, "present": 0, "absent": 0, "od": 0})
        bucket["total"] += 1
        if l.status == "Present":
            bucket["present"] += 1
        elif l.status == "On Duty":
            bucket["od"] += 1
        else:
            bucket["absent"] += 1

    student_rows = []
    pcts: list[float] = []
    below_75 = 0
    for s in students:
        b = counts_by_student.get(s.id, {"total": 0, "present": 0, "absent": 0, "od": 0})
        attended = b["present"] + b["od"]
        pct = round((attended / b["total"]) * 100.0, 1) if b["total"] > 0 else None
        if pct is not None:
            pcts.append(pct)
            if pct < 75.0:
                below_75 += 1
        student_rows.append(
            {
                "student_user_id": s.id,
                "student_name": s.full_name,
                "usn": s.usn or s.username,
                "department_code": s.department_code,
                "semester": s.semester,
                "status_for_date": day_logs[s.id].status if s.id in day_logs else None,
                "total_classes": b["total"],
                "attended_classes": attended,
                "absent_classes": b["absent"],
                "on_duty_classes": b["od"],
                "attendance_percentage": pct,
            }
        )

    return {
        "course": {"id": course.id, "code": course.code, "name": course.name, "semester": course.semester, "department_code": course.department_code},
        "attendance_date": target_date.isoformat(),
        "already_marked_for_date": len(day_logs) > 0,
        "recorded_dates": distinct_dates,
        "statistics": {
            "enrolled_students": len(students),
            "total_sessions": len(distinct_dates),
            "average_attendance_pct": round(sum(pcts) / len(pcts), 1) if pcts else None,
            "below_75_count": below_75,
        },
        "students": student_rows,
    }


@router.post("/faculty/courses/{course_id}/attendance")
def save_course_attendance(
    course_id: int,
    payload: SaveCourseAttendanceRequest,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    course = _verify_teacher_course(db, current_user, course_id)
    enrolled_ids = {s.id for s in _get_enrolled_students(db, course_id)}
    req_student_ids = [r.student_user_id for r in payload.records]

    invalid_ids = [sid for sid in req_student_ids if sid not in enrolled_ids]
    if invalid_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more students are not enrolled in this course.",
        )

    existing_map = {
        l.student_user_id: l
        for l in db.query(AttendanceLog)
        .filter(
            AttendanceLog.course_id == course_id,
            AttendanceLog.attendance_date == payload.attendance_date,
            AttendanceLog.student_user_id.in_(req_student_ids),
        )
        .all()
    }

    now = datetime.now(timezone.utc)
    new_logs: list[AttendanceLog] = []
    updated_count = 0
    for rec in payload.records:
        if rec.student_user_id in existing_map:
            existing_map[rec.student_user_id].status = rec.status
            existing_map[rec.student_user_id].marked_by_user_id = current_user.id
            existing_map[rec.student_user_id].updated_at = now
            updated_count += 1
        else:
            new_logs.append(
                AttendanceLog(
                    student_user_id=rec.student_user_id,
                    course_id=course_id,
                    attendance_date=payload.attendance_date,
                    status=rec.status,
                    marked_by_user_id=current_user.id,
                )
            )
    if new_logs:
        db.add_all(new_logs)
    db.flush()

    _sync_student_attendance_summary(db, course, req_student_ids)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="course_attendance_saved",
        entity_type="course",
        entity_id=course.code,
        details={"date": payload.attendance_date.isoformat(), "created": len(new_logs), "updated": updated_count},
    )
    db.commit()

    return get_course_attendance(course_id=course_id, attendance_date=payload.attendance_date, current_user=current_user, db=db)


@router.get("/faculty/courses/{course_id}/marks")
def get_course_marks(
    course_id: int,
    assessment_type: str = "Internal Assessment 1",
    academic_year: str = "2026-2027",
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    course = _verify_teacher_course(db, current_user, course_id)
    students = _get_enrolled_students(db, course_id)
    student_ids = [s.id for s in students]

    existing_marks = (
        {
            m.student_user_id: m
            for m in db.query(StudentMark)
            .filter(
                StudentMark.course_id == course_id,
                StudentMark.academic_year == academic_year,
                StudentMark.assessment_type == assessment_type,
                StudentMark.student_user_id.in_(student_ids),
            )
            .all()
        }
        if student_ids
        else {}
    )

    rows = []
    pcts: list[float] = []
    max_marks_found = None
    for s in students:
        m = existing_marks.get(s.id)
        if m:
            pcts.append(m.percentage)
            max_marks_found = m.maximum_marks
        rows.append(
            {
                "student_user_id": s.id,
                "student_name": s.full_name,
                "usn": s.usn or s.username,
                "marks_obtained": m.marks_obtained if m else None,
                "maximum_marks": m.maximum_marks if m else None,
                "percentage": m.percentage if m else None,
                "updated_at": m.updated_at.isoformat() if m else None,
            }
        )

    return {
        "course": {"id": course.id, "code": course.code, "name": course.name, "semester": course.semester, "department_code": course.department_code},
        "assessment_type": assessment_type,
        "academic_year": academic_year,
        "maximum_marks": max_marks_found or 50,
        "statistics": {
            "enrolled_students": len(students),
            "graded_count": len(pcts),
            "average_pct": round(sum(pcts) / len(pcts), 1) if pcts else None,
            "highest_pct": max(pcts) if pcts else None,
            "lowest_pct": min(pcts) if pcts else None,
        },
        "students": rows,
    }


@router.post("/faculty/courses/{course_id}/marks")
def save_course_marks(
    course_id: int,
    payload: SaveCourseMarksRequest,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    course = _verify_teacher_course(db, current_user, course_id)
    enrolled_students = {s.id: s for s in _get_enrolled_students(db, course_id)}
    req_ids = [r.student_user_id for r in payload.records]

    for rec in payload.records:
        if rec.student_user_id not in enrolled_students:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Student is not enrolled in this course.")
        if rec.marks_obtained > payload.maximum_marks:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Marks obtained ({rec.marks_obtained}) cannot exceed maximum marks ({payload.maximum_marks}).",
            )

    existing_map = {
        m.student_user_id: m
        for m in db.query(StudentMark)
        .filter(
            StudentMark.course_id == course_id,
            StudentMark.academic_year == payload.academic_year,
            StudentMark.assessment_type == payload.assessment_type,
            StudentMark.student_user_id.in_(req_ids),
        )
        .all()
    }

    now = datetime.now(timezone.utc)
    new_marks: list[StudentMark] = []
    for rec in payload.records:
        stu = enrolled_students[rec.student_user_id]
        pct = round((rec.marks_obtained / payload.maximum_marks) * 100.0, 1)
        if rec.student_user_id in existing_map:
            m = existing_map[rec.student_user_id]
            m.marks_obtained = rec.marks_obtained
            m.maximum_marks = payload.maximum_marks
            m.percentage = pct
            m.is_published = True
            m.uploaded_by_user_id = current_user.id
            m.updated_at = now
        else:
            new_marks.append(
                StudentMark(
                    student_user_id=stu.id,
                    usn=stu.usn or stu.username,
                    department_code=course.department_code,
                    academic_year=payload.academic_year,
                    semester=course.semester,
                    course_id=course.id,
                    course_code=course.code,
                    course_name=course.name,
                    assessment_type=payload.assessment_type,
                    marks_obtained=rec.marks_obtained,
                    maximum_marks=payload.maximum_marks,
                    percentage=pct,
                    is_published=True,
                    uploaded_by_user_id=current_user.id,
                )
            )
        create_notification(
            db,
            user_id=stu.id,
            title=f"Marks Updated: {course.code} ({payload.assessment_type})",
            message=f"{current_user.full_name} updated your {payload.assessment_type} marks for {course.name}: {rec.marks_obtained}/{payload.maximum_marks} ({pct}%).",
            notification_type="marks_published",
        )

    if new_marks:
        db.add_all(new_marks)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="course_marks_saved",
        entity_type="course",
        entity_id=course.code,
        details={"assessment": payload.assessment_type, "count": len(payload.records)},
    )
    db.commit()

    return get_course_marks(
        course_id=course_id,
        assessment_type=payload.assessment_type,
        academic_year=payload.academic_year,
        current_user=current_user,
        db=db,
    )


# ==============================================================================
# STUDENT — My Academics (Strictly Read-Only, Own Enrolled Courses Only)
# ==============================================================================
@router.get("/student/my-academics")
def get_student_my_academics(
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    enrolled_courses = (
        db.query(Course)
        .join(StudentCourseEnrollment, StudentCourseEnrollment.course_id == Course.id)
        .filter(StudentCourseEnrollment.student_user_id == current_user.id)
        .order_by(Course.semester.asc(), Course.code.asc())
        .all()
    )
    enrolled_course_ids = [c.id for c in enrolled_courses]

    logs = (
        db.query(AttendanceLog)
        .filter(AttendanceLog.student_user_id == current_user.id, AttendanceLog.course_id.in_(enrolled_course_ids))
        .all()
        if enrolled_course_ids
        else []
    )
    logs_by_course: dict[int, list[AttendanceLog]] = {}
    for l in logs:
        logs_by_course.setdefault(l.course_id, []).append(l)

    attendance_list = []
    att_pcts: list[float] = []
    below_75 = 0
    for c in enrolled_courses:
        c_logs = logs_by_course.get(c.id, [])
        total = len(c_logs)
        present = sum(1 for l in c_logs if l.status == "Present")
        od = sum(1 for l in c_logs if l.status == "On Duty")
        absent = sum(1 for l in c_logs if l.status == "Absent")
        attended = present + od
        pct = round((attended / total) * 100.0, 1) if total > 0 else None
        warn = pct is not None and pct < 75.0
        if pct is not None:
            att_pcts.append(pct)
            if warn:
                below_75 += 1
        attendance_list.append(
            {
                "course_id": c.id,
                "course_code": c.code,
                "course_name": c.name,
                "semester": c.semester,
                "total_classes": total,
                "attended_classes": attended,
                "present_classes": present,
                "on_duty_classes": od,
                "absent_classes": absent,
                "percentage": pct,
                "below_75_warning": warn,
            }
        )

    marks_rows = (
        db.query(StudentMark)
        .filter(
            StudentMark.student_user_id == current_user.id,
            StudentMark.is_published.is_(True),
            StudentMark.course_id.in_(enrolled_course_ids),
        )
        .order_by(StudentMark.course_code.asc(), StudentMark.assessment_type.asc())
        .all()
        if enrolled_course_ids
        else []
    )

    total_obtained = round(sum(m.marks_obtained for m in marks_rows), 1) if marks_rows else 0.0
    total_maximum = round(sum(m.maximum_marks for m in marks_rows), 1) if marks_rows else 0.0
    overall_marks_pct = round((total_obtained / total_maximum) * 100.0, 1) if total_maximum > 0 else None

    return {
        "student": {
            "id": current_user.id,
            "full_name": current_user.full_name,
            "usn": current_user.usn or current_user.username,
            "department_code": current_user.department_code,
            "semester": current_user.semester,
        },
        "summary": {
            "total_enrolled_courses": len(enrolled_courses),
            "overall_attendance_pct": round(sum(att_pcts) / len(att_pcts), 1) if att_pcts else None,
            "courses_below_75": below_75,
            "total_marks_obtained": total_obtained,
            "total_maximum_marks": total_maximum,
            "overall_marks_pct": overall_marks_pct,
        },
        "attendance": attendance_list,
        "marks": [
            {
                "id": m.id,
                "course_id": m.course_id,
                "course_code": m.course_code,
                "course_name": m.course_name,
                "semester": m.semester,
                "assessment_type": m.assessment_type,
                "marks_obtained": m.marks_obtained,
                "maximum_marks": m.maximum_marks,
                "percentage": m.percentage,
                "updated_at": m.updated_at.isoformat(),
            }
            for m in marks_rows
        ],
    }


# ==============================================================================
# HOD — Course Allocation to Department Faculty
# ==============================================================================
class CourseAllocateRequest(BaseModel):
    teacher_user_id: int
    course_ids: list[int] = Field(min_length=1, max_length=20)
    academic_year: str = Field(default="2026-2027", min_length=4, max_length=32)


@router.get("/hod/course-allocations")
def get_hod_course_allocations(
    academic_year: str = "2026-2027",
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    dept = current_user.department_code
    faculty_list = (
        db.query(User)
        .filter(User.role == "faculty", User.department_code == dept, User.is_active.is_(True))
        .order_by(User.full_name.asc())
        .all()
    )
    courses = (
        db.query(Course)
        .filter(Course.department_code == dept)
        .order_by(Course.semester.asc(), Course.code.asc())
        .all()
    )
    faculty_map = {f.id: f for f in faculty_list}
    course_map = {c.id: c for c in courses}

    assignment_rows = (
        db.query(TeacherCourseAssignment)
        .join(Course, TeacherCourseAssignment.course_id == Course.id)
        .filter(
            Course.department_code == dept,
            TeacherCourseAssignment.academic_year == academic_year,
        )
        .order_by(Course.semester.asc(), Course.code.asc())
        .all()
    )

    count_by_faculty: dict[int, int] = {f.id: 0 for f in faculty_list}
    assignments_out = []
    for a in assignment_rows:
        fac = faculty_map.get(a.teacher_user_id)
        crs = course_map.get(a.course_id)
        if not fac or not crs:
            continue
        count_by_faculty[fac.id] = count_by_faculty.get(fac.id, 0) + 1
        assignments_out.append(
            {
                "id": a.id,
                "teacher_user_id": fac.id,
                "teacher_name": fac.full_name,
                "faculty_id": fac.faculty_id or fac.username,
                "course_id": crs.id,
                "course_code": crs.code,
                "course_name": crs.name,
                "semester": crs.semester,
                "credits": crs.credits,
                "academic_year": a.academic_year,
            }
        )

    return {
        "department_code": dept,
        "academic_year": academic_year,
        "faculty_list": [
            {
                "id": f.id,
                "full_name": f.full_name,
                "faculty_id": f.faculty_id or f.username,
                "email": f.email,
                "designation": f.designation,
                "course_count": count_by_faculty.get(f.id, 0),
            }
            for f in faculty_list
        ],
        "courses": [
            {
                "id": c.id,
                "code": c.code,
                "name": c.name,
                "semester": c.semester,
                "credits": c.credits,
            }
            for c in courses
        ],
        "assignments": assignments_out,
    }


@router.post("/hod/course-allocations")
def assign_courses_to_faculty(
    payload: CourseAllocateRequest,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    dept = current_user.department_code
    faculty = (
        db.query(User)
        .filter(
            User.id == payload.teacher_user_id,
            User.role == "faculty",
            User.department_code == dept,
            User.is_active.is_(True),
        )
        .first()
    )
    if not faculty:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Faculty member not found in your department.",
        )

    courses = (
        db.query(Course)
        .filter(Course.id.in_(payload.course_ids), Course.department_code == dept)
        .all()
    )
    if len(courses) != len(set(payload.course_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more selected courses do not belong to your department.",
        )

    assigned_codes = []
    for c in courses:
        existing = (
            db.query(TeacherCourseAssignment)
            .filter(
                TeacherCourseAssignment.teacher_user_id == faculty.id,
                TeacherCourseAssignment.course_id == c.id,
                TeacherCourseAssignment.academic_year == payload.academic_year,
            )
            .first()
        )
        if not existing:
            db.add(
                TeacherCourseAssignment(
                    teacher_user_id=faculty.id,
                    course_id=c.id,
                    academic_year=payload.academic_year,
                )
            )
            assigned_codes.append(c.code)

    if assigned_codes:
        create_notification(
            db,
            user_id=faculty.id,
            title="New Course Assignment",
            message=f"HOD {current_user.full_name} assigned course(s) {', '.join(assigned_codes)} for AY {payload.academic_year}.",
            notification_type="course_allocation",
        )
        record_audit_event(
            db,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            action="faculty_courses_assigned",
            entity_type="teacher_course_assignment",
            entity_id=str(faculty.id),
            details={"faculty_name": faculty.full_name, "courses": assigned_codes, "academic_year": payload.academic_year},
        )
    db.commit()

    return {
        "faculty_name": faculty.full_name,
        "assigned_count": len(assigned_codes),
        "assigned_courses": assigned_codes,
    }


@router.delete("/hod/course-allocations/{assignment_id}")
def remove_faculty_course_assignment(
    assignment_id: int,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    dept = current_user.department_code
    row = (
        db.query(TeacherCourseAssignment, Course)
        .join(Course, TeacherCourseAssignment.course_id == Course.id)
        .filter(TeacherCourseAssignment.id == assignment_id, Course.department_code == dept)
        .first()
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course assignment not found in your department.",
        )
    assignment, course = row
    db.delete(assignment)
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="faculty_course_unassigned",
        entity_type="teacher_course_assignment",
        entity_id=str(assignment_id),
        details={"course_code": course.code, "teacher_user_id": assignment.teacher_user_id},
    )
    db.commit()
    return {"status": "removed", "assignment_id": assignment_id}
