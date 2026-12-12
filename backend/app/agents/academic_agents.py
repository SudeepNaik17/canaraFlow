import csv
import io
import re
import time
import uuid
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.agents.audit_agent import record_agent_activity
from app.models.models import (
    Course,
    Department,
    StudentAttendance,
    StudentMark,
    User,
    VALID_DEPARTMENTS,
)

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _parse_csv_rows(raw_bytes: bytes) -> tuple[list[str], list[dict[str, str]]]:
    text = raw_bytes.decode("utf-8-sig", errors="replace").strip()
    if not text:
        return [], []
    first_line = text.splitlines()[0]
    delimiter = "|" if "|" in first_line and "," not in first_line else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    headers = [h.strip() for h in (reader.fieldnames or [])]
    rows: list[dict[str, str]] = []
    for raw_row in reader:
        cleaned = {(k or "").strip(): (v or "").strip() for k, v in raw_row.items() if k is not None}
        if any(cleaned.values()):
            rows.append(cleaned)
    return headers, rows


def _get_field(row: dict[str, str], *candidates: str) -> str:
    lower_map = {k.lower().replace("_", " ").strip(): v for k, v in row.items()}
    for cand in candidates:
        val = lower_map.get(cand.lower())
        if val is not None:
            return val.strip()
    return ""


# ==============================================================================
# 1. Administration Agent — Bulk Student CSV Validation & Coordination
# ==============================================================================
def run_administration_agent_validate_students(
    db: Session,
    *,
    csv_bytes: bytes,
    filename: str,
    actor_user: User,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    headers, rows = _parse_csv_rows(csv_bytes)

    existing_emails = {e[0].lower() for e in db.query(User.email).all()}
    existing_usns = {u[0].upper() for u in db.query(User.usn).filter(User.usn.isnot(None)).all()}
    existing_usernames = {u[0].lower() for u in db.query(User.username).all()}

    seen_emails: set[str] = set()
    seen_usns: set[str] = set()
    preview_rows: list[dict[str, Any]] = []
    valid_count = 0
    invalid_count = 0

    for idx, row in enumerate(rows, start=1):
        name = _get_field(row, "student name", "name", "full name")
        usn = _get_field(row, "usn", "register number", "roll number").upper()
        email = _get_field(row, "email", "email address").lower()
        password = _get_field(row, "password", "temp password", "temporary password")
        dept = _get_field(row, "department", "department code", "dept").upper()
        sem_raw = _get_field(row, "semester", "sem")
        semester = int(sem_raw) if sem_raw.isdigit() else 0

        errors: list[str] = []
        if len(name) < 2:
            errors.append("Missing or invalid Student Name.")
        if not usn or len(usn) < 4:
            errors.append("Missing or invalid USN.")
        if not EMAIL_REGEX.match(email):
            errors.append("Invalid Email address.")
        if len(password) < 6:
            errors.append("Temporary password must be at least 6 characters.")
        if dept not in VALID_DEPARTMENTS:
            errors.append(f"Department '{dept}' must be one of CSE, AIML, IS, EC.")
        if not (1 <= semester <= 8):
            errors.append("Semester is required and must be between 1 and 8.")

        if usn and (usn in existing_usns or usn.lower() in existing_usernames):
            errors.append(f"Duplicate USN '{usn}' already exists in database.")
        elif usn and usn in seen_usns:
            errors.append(f"Duplicate USN '{usn}' inside CSV.")

        if email and email in existing_emails:
            errors.append(f"Duplicate Email '{email}' already exists in database.")
        elif email and email in seen_emails:
            errors.append(f"Duplicate Email '{email}' inside CSV.")

        if usn:
            seen_usns.add(usn)
        if email:
            seen_emails.add(email)

        is_valid = len(errors) == 0
        if is_valid:
            valid_count += 1
        else:
            invalid_count += 1

        preview_rows.append(
            {
                "row_number": idx,
                "student_name": name,
                "usn": usn,
                "email": email,
                "password": password,
                "department_code": dept,
                "semester": semester,
                "is_valid": is_valid,
                "errors": errors,
            }
        )

    summary = (
        f"Administration Agent validated '{filename}': {len(rows)} row(s) parsed, "
        f"{valid_count} valid, {invalid_count} invalid."
    )
    dur = int((time.perf_counter() - t0) * 1000)
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Administration Agent",
        action="validate_student_csv",
        user_id=actor_user.id,
        input_summary=f"file={filename}, headers={headers}",
        output_summary=summary,
        status="success" if valid_count > 0 else "warning",
        execution_mode="deterministic_fallback",
        duration_ms=dur,
    )
    db.commit()

    return {
        "trace_id": trace_id,
        "filename": filename,
        "total_rows": len(rows),
        "valid_count": valid_count,
        "invalid_count": invalid_count,
        "summary": summary,
        "rows": preview_rows,
    }


# ==============================================================================
# 2. Academic Management Agent — Bulk Marks CSV Validation
# ==============================================================================
def run_academic_management_agent_validate_marks(
    db: Session,
    *,
    csv_bytes: bytes,
    filename: str,
    department_code: str,
    academic_year: str,
    semester: int,
    course_id: int,
    assessment_type: str,
    actor_user: User,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    headers, rows = _parse_csv_rows(csv_bytes)

    course = db.query(Course).filter(Course.id == course_id).first()
    course_errors: list[str] = []
    if not course:
        course_errors.append("Selected course does not exist.")
    elif course.department_code != department_code or course.semester != semester:
        course_errors.append(
            f"Course '{course.code}' belongs to {course.department_code} Semester {course.semester}, "
            f"not {department_code} Semester {semester}."
        )

    dept_students = (
        db.query(User)
        .filter(User.role == "student", User.department_code == department_code, User.is_active.is_(True))
        .all()
    )
    all_students_by_usn = {
        (u.usn or "").upper(): u
        for u in db.query(User).filter(User.role == "student", User.usn.isnot(None)).all()
    }
    existing_marks_user_ids = {
        m[0]
        for m in db.query(StudentMark.student_user_id)
        .filter(
            StudentMark.academic_year == academic_year,
            StudentMark.semester == semester,
            StudentMark.course_id == course_id,
            StudentMark.assessment_type == assessment_type,
        )
        .all()
    }

    seen_usns: set[str] = set()
    preview_rows: list[dict[str, Any]] = []
    valid_count = 0
    invalid_count = 0

    for idx, row in enumerate(rows, start=1):
        usn = _get_field(row, "usn", "register number", "roll number").upper()
        stu_name = _get_field(row, "student name", "name")
        obtained_raw = _get_field(row, "marks obtained", "marks", "obtained")
        max_raw = _get_field(row, "maximum marks", "max marks", "total marks")

        row_errors = list(course_errors)
        student = all_students_by_usn.get(usn)
        if not usn:
            row_errors.append("Missing USN.")
        elif not student:
            row_errors.append(f"USN '{usn}' does not exist in student registry.")
        else:
            if student.department_code != department_code:
                row_errors.append(f"Student '{usn}' belongs to {student.department_code}, not {department_code}.")
            if (student.semester or 1) != semester:
                row_errors.append(f"Student '{usn}' is in Semester {student.semester}, not Semester {semester}.")
            if student.id in existing_marks_user_ids:
                row_errors.append(f"Marks already uploaded for '{usn}' in {assessment_type}.")

        if usn in seen_usns:
            row_errors.append(f"Duplicate USN '{usn}' inside CSV.")
        if usn:
            seen_usns.add(usn)

        obtained_val = None
        max_val = None
        try:
            obtained_val = float(obtained_raw)
        except ValueError:
            row_errors.append("Marks Obtained must be numeric.")
        try:
            max_val = float(max_raw)
        except ValueError:
            row_errors.append("Maximum Marks must be numeric.")

        if obtained_val is not None and max_val is not None:
            if max_val <= 0:
                row_errors.append("Maximum Marks must be greater than 0.")
            elif obtained_val < 0:
                row_errors.append("Marks Obtained cannot be negative.")
            elif obtained_val > max_val:
                row_errors.append(f"Marks Obtained ({obtained_val}) exceeds Maximum Marks ({max_val}).")

        is_valid = len(row_errors) == 0
        if is_valid:
            valid_count += 1
        else:
            invalid_count += 1

        pct = round((obtained_val / max_val) * 100.0, 1) if (obtained_val is not None and max_val and max_val > 0) else 0.0
        preview_rows.append(
            {
                "row_number": idx,
                "student_user_id": student.id if student else None,
                "usn": usn,
                "student_name": student.full_name if student else stu_name,
                "marks_obtained": obtained_val,
                "maximum_marks": max_val,
                "percentage": pct,
                "is_valid": is_valid,
                "errors": row_errors,
            }
        )

    summary = (
        f"Academic Management Agent validated '{filename}' for {department_code} Sem {semester} "
        f"({course.code if course else 'Unknown'} - {assessment_type}): "
        f"{valid_count} valid, {invalid_count} invalid out of {len(rows)} row(s)."
    )
    dur = int((time.perf_counter() - t0) * 1000)
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Academic Management Agent",
        action="validate_marks_csv",
        user_id=actor_user.id,
        input_summary=f"file={filename}, dept={department_code}, sem={semester}, course={course.code if course else course_id}",
        output_summary=summary,
        status="success" if valid_count > 0 else "warning",
        execution_mode="deterministic_fallback",
        duration_ms=dur,
    )
    db.commit()

    return {
        "trace_id": trace_id,
        "filename": filename,
        "department_code": department_code,
        "academic_year": academic_year,
        "semester": semester,
        "course_id": course_id,
        "course_code": course.code if course else "",
        "course_name": course.name if course else "",
        "assessment_type": assessment_type,
        "total_rows": len(rows),
        "valid_count": valid_count,
        "invalid_count": invalid_count,
        "summary": summary,
        "rows": preview_rows,
        "department_student_count": len(dept_students),
    }


# ==============================================================================
# 3. Performance Monitoring Agent — Academic Status & Analytics
# ==============================================================================
def _build_student_profile_payload(
    *,
    student: User,
    marks: list[StudentMark],
    attendance_rows: list[StudentAttendance],
    att_threshold: float,
    good_pct: float,
    risk_pct: float,
) -> dict[str, Any]:
    overall_pct = round(sum(m.percentage for m in marks) / len(marks), 1) if marks else None
    attendance_pct = round(sum(a.percentage for a in attendance_rows) / len(attendance_rows), 1) if attendance_rows else None

    low_attendance = attendance_pct is not None and attendance_pct < att_threshold
    low_marks = overall_pct is not None and overall_pct < risk_pct
    needs_improvement_marks = overall_pct is not None and risk_pct <= overall_pct < good_pct

    if low_attendance and (low_marks or needs_improvement_marks):
        academic_status = "At Risk"
    elif low_marks:
        academic_status = "At Risk"
    elif low_attendance:
        academic_status = "Attendance Shortage"
    elif needs_improvement_marks:
        academic_status = "Needs Improvement"
    else:
        academic_status = "Good Standing"

    sem_buckets: dict[int, list[StudentMark]] = {}
    for m in marks:
        sem_buckets.setdefault(m.semester, []).append(m)
    semester_summary = [
        {
            "semester": sem,
            "subjects_count": len({m.course_code for m in items}),
            "assessments_count": len(items),
            "average_percentage": round(sum(m.percentage for m in items) / len(items), 1),
        }
        for sem, items in sorted(sem_buckets.items())
    ]

    return {
        "student_id": student.id,
        "student_name": student.full_name,
        "usn": student.usn or student.username,
        "email": student.email,
        "department_code": student.department_code,
        "current_semester": student.semester or 1,
        "attendance_percentage": attendance_pct,
        "overall_performance": overall_pct,
        "academic_status": academic_status,
        "thresholds": {
            "attendance_threshold": att_threshold,
            "good_standing_pct": good_pct,
            "at_risk_pct": risk_pct,
        },
        "total_subjects": len({m.course_code for m in marks}) or len({a.course_code for a in attendance_rows}),
        "marks": [
            {
                "id": m.id,
                "academic_year": m.academic_year,
                "semester": m.semester,
                "course_code": m.course_code,
                "course_name": m.course_name,
                "assessment_type": m.assessment_type,
                "marks_obtained": m.marks_obtained,
                "maximum_marks": m.maximum_marks,
                "percentage": m.percentage,
                "is_published": m.is_published,
                "updated_at": m.updated_at.isoformat(),
            }
            for m in marks
        ],
        "attendance": [
            {
                "id": a.id,
                "course_code": a.course_code,
                "course_name": a.course_name,
                "semester": a.semester,
                "total_classes": a.total_classes,
                "attended_classes": a.attended_classes,
                "percentage": a.percentage,
            }
            for a in attendance_rows
        ],
        "semester_summary": semester_summary,
    }


def compute_student_academic_profile(
    db: Session,
    *,
    student: User,
    published_only: bool = True,
) -> dict[str, Any]:
    dept_cfg = db.query(Department).filter(Department.code == student.department_code).first()
    att_threshold = dept_cfg.attendance_threshold if dept_cfg else 75.0
    good_pct = dept_cfg.good_standing_pct if dept_cfg else 60.0
    risk_pct = dept_cfg.at_risk_pct if dept_cfg else 45.0

    marks_query = db.query(StudentMark).filter(StudentMark.student_user_id == student.id)
    if published_only:
        marks_query = marks_query.filter(StudentMark.is_published.is_(True))
    marks = marks_query.order_by(StudentMark.semester.desc(), StudentMark.course_code.asc()).all()

    attendance_rows = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.student_user_id == student.id)
        .order_by(StudentAttendance.semester.desc(), StudentAttendance.course_code.asc())
        .all()
    )

    return _build_student_profile_payload(
        student=student,
        marks=marks,
        attendance_rows=attendance_rows,
        att_threshold=att_threshold,
        good_pct=good_pct,
        risk_pct=risk_pct,
    )


def compute_department_student_profiles(
    db: Session,
    *,
    department_code: str,
    published_only: bool = False,
) -> list[dict[str, Any]]:
    """Batch-load all student profiles in a department with O(1) queries (eliminates N+1)."""
    dept_cfg = db.query(Department).filter(Department.code == department_code).first()
    att_threshold = dept_cfg.attendance_threshold if dept_cfg else 75.0
    good_pct = dept_cfg.good_standing_pct if dept_cfg else 60.0
    risk_pct = dept_cfg.at_risk_pct if dept_cfg else 45.0

    students = (
        db.query(User)
        .filter(User.role == "student", User.department_code == department_code, User.is_active.is_(True))
        .order_by(User.usn.asc())
        .all()
    )
    if not students:
        return []

    student_ids = [s.id for s in students]
    marks_query = db.query(StudentMark).filter(StudentMark.student_user_id.in_(student_ids))
    if published_only:
        marks_query = marks_query.filter(StudentMark.is_published.is_(True))
    all_marks = marks_query.order_by(StudentMark.semester.desc(), StudentMark.course_code.asc()).all()

    all_attendance = (
        db.query(StudentAttendance)
        .filter(StudentAttendance.student_user_id.in_(student_ids))
        .order_by(StudentAttendance.semester.desc(), StudentAttendance.course_code.asc())
        .all()
    )

    marks_by_student: dict[int, list[StudentMark]] = {}
    for m in all_marks:
        marks_by_student.setdefault(m.student_user_id, []).append(m)

    att_by_student: dict[int, list[StudentAttendance]] = {}
    for a in all_attendance:
        att_by_student.setdefault(a.student_user_id, []).append(a)

    return [
        _build_student_profile_payload(
            student=s,
            marks=marks_by_student.get(s.id, []),
            attendance_rows=att_by_student.get(s.id, []),
            att_threshold=att_threshold,
            good_pct=good_pct,
            risk_pct=risk_pct,
        )
        for s in students
    ]


def run_performance_monitoring_agent(
    db: Session,
    *,
    department_code: str,
    actor_user: User,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"
    profiles = compute_department_student_profiles(db, department_code=department_code, published_only=False)

    status_counts = {"Good Standing": 0, "Needs Improvement": 0, "Attendance Shortage": 0, "At Risk": 0}
    attention_list: list[dict[str, Any]] = []
    for p in profiles:
        st = p["academic_status"]
        status_counts[st] = status_counts.get(st, 0) + 1
        if st != "Good Standing":
            attention_list.append(
                {
                    "student_id": p["student_id"],
                    "student_name": p["student_name"],
                    "usn": p["usn"],
                    "academic_status": st,
                    "attendance_percentage": p["attendance_percentage"],
                    "overall_performance": p["overall_performance"],
                }
            )

    perf_vals = [p["overall_performance"] for p in profiles if p["overall_performance"] is not None]
    dept_avg = round(sum(perf_vals) / len(perf_vals), 1) if perf_vals else None
    summary_text = (
        f"Performance Monitoring Agent analyzed {len(profiles)} student(s) in {department_code}: "
        f"Avg Performance={dept_avg if dept_avg is not None else 'N/A'}%, "
        f"At Risk={status_counts['At Risk']}, Attendance Shortage={status_counts['Attendance Shortage']}, "
        f"Needs Improvement={status_counts['Needs Improvement']}."
    )
    dur = int((time.perf_counter() - t0) * 1000)
    record_agent_activity(
        db,
        trace_id=trace_id,
        agent_name="Performance Monitoring Agent",
        action="analyze_department_performance",
        user_id=actor_user.id,
        input_summary=f"department={department_code}",
        output_summary=summary_text,
        status="success",
        execution_mode="deterministic_fallback",
        duration_ms=dur,
    )
    db.commit()

    return {
        "trace_id": trace_id,
        "department_code": department_code,
        "total_students": len(profiles),
        "department_average_percentage": dept_avg,
        "status_counts": status_counts,
        "students_requiring_attention": attention_list,
        "summary": summary_text,
    }
