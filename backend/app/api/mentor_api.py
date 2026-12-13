from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.academic_agents import compute_student_academic_profile
from app.database.session import get_db
from app.models.models import (
    AttendanceLog,
    Course,
    ExtracurricularActivity,
    MentoringSessionRemark,
    StudentCourseEnrollment,
    StudentMark,
    User,
)
from app.security.auth import require_roles
from app.services.routing import create_notification, record_audit_event

router = APIRouter(prefix="/api", tags=["Mentor Allocation & Monitoring"])


class MentorAllocateRequest(BaseModel):
    mentor_user_id: int
    student_user_ids: list[int] = Field(min_length=1, max_length=25)


class ExtracurricularCreateRequest(BaseModel):
    activity_name: str = Field(min_length=2, max_length=255)
    category: str = Field(pattern="^(Club|Sports|Event|Achievement)$")
    role_or_achievement: str = Field(min_length=2, max_length=255)
    event_date: Optional[date] = None
    remarks: Optional[str] = Field(default=None, max_length=500)


class MentoringRemarkCreateRequest(BaseModel):
    session_date: Optional[date] = None
    topic: Optional[str] = Field(default=None, max_length=255)
    remarks: str = Field(min_length=2, max_length=2000)
    action_items: Optional[str] = Field(default=None, max_length=1000)
    follow_up_date: Optional[date] = None


def _grade_for_pct(pct: float) -> str:
    if pct >= 90:
        return "O"
    if pct >= 80:
        return "A+"
    if pct >= 70:
        return "A"
    if pct >= 60:
        return "B+"
    if pct >= 50:
        return "B"
    if pct >= 45:
        return "C"
    return "F"


# ==============================================================================
# 1. HOD — Mentor Allocation & Reassignment
# ==============================================================================
@router.get("/hod/mentors-overview")
def get_hod_mentors_overview(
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
    students = (
        db.query(User)
        .filter(User.role == "student", User.department_code == dept, User.is_active.is_(True))
        .order_by(User.usn.asc())
        .all()
    )

    faculty_map = {f.id: f for f in faculty_list}
    mentees_by_mentor: dict[int, list[dict]] = {f.id: [] for f in faculty_list}
    unassigned_students: list[dict] = []
    assigned_students: list[dict] = []

    for s in students:
        s_payload = {
            "id": s.id,
            "full_name": s.full_name,
            "usn": s.usn or s.username,
            "email": s.email,
            "department_code": s.department_code,
            "semester": s.semester or 1,
            "mentor_id": s.mentor_id,
            "mentor_name": faculty_map[s.mentor_id].full_name if s.mentor_id in faculty_map else None,
        }
        if s.mentor_id and s.mentor_id in faculty_map:
            assigned_students.append(s_payload)
            mentees_by_mentor[s.mentor_id].append(s_payload)
        else:
            unassigned_students.append(s_payload)

    mentor_groups = [
        {
            "mentor": {
                "id": f.id,
                "full_name": f.full_name,
                "faculty_id": f.faculty_id or f.username,
                "email": f.email,
                "designation": f.designation,
                "mentee_count": len(mentees_by_mentor.get(f.id, [])),
            },
            "mentees": mentees_by_mentor.get(f.id, []),
        }
        for f in faculty_list
    ]

    return {
        "department_code": dept,
        "faculty_mentors": [g["mentor"] for g in mentor_groups],
        "unassigned_students": unassigned_students,
        "assigned_students": assigned_students,
        "mentor_groups": mentor_groups,
    }


@router.post("/hod/mentor-allocate")
def allocate_mentor_to_students(
    payload: MentorAllocateRequest,
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    dept = current_user.department_code
    mentor = (
        db.query(User)
        .filter(
            User.id == payload.mentor_user_id,
            User.role == "faculty",
            User.is_active.is_(True),
        )
        .first()
    )
    if not mentor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Faculty mentor not found.")
    if mentor.department_code != dept:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="HOD can only assign mentors belonging to their own department.",
        )

    students = (
        db.query(User)
        .filter(User.id.in_(payload.student_user_ids), User.role == "student", User.is_active.is_(True))
        .all()
    )
    if len(students) != len(set(payload.student_user_ids)):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="One or more selected students were not found.")

    for s in students:
        if s.department_code != dept:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Student {s.usn or s.full_name} does not belong to {dept} department.",
            )

    for s in students:
        s.mentor_id = mentor.id
        create_notification(
            db,
            user_id=s.id,
            title="Faculty Mentor Assigned",
            message=f"{mentor.full_name} has been assigned as your faculty mentor by the {dept} HOD.",
            notification_type="mentor_assigned",
        )

    create_notification(
        db,
        user_id=mentor.id,
        title="New Mentees Assigned",
        message=f"{len(students)} student(s) in {dept} have been assigned to you for mentoring.",
        notification_type="mentor_assigned",
    )

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="mentor_allocated",
        entity_type="mentor_group",
        entity_id=str(mentor.id),
        details={
            "mentor_name": mentor.full_name,
            "department": dept,
            "student_ids": [s.id for s in students],
        },
    )
    db.commit()

    return {
        "status": "allocated",
        "mentor_id": mentor.id,
        "mentor_name": mentor.full_name,
        "assigned_count": len(students),
    }


# ==============================================================================
# 2. MENTOR (FACULTY) — My Mentees & Detailed Student Performance Tracking
# ==============================================================================
@router.get("/faculty/my-mentees")
def list_my_mentees(
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    mentees = (
        db.query(User)
        .filter(User.role == "student", User.mentor_id == current_user.id, User.is_active.is_(True))
        .order_by(User.usn.asc())
        .all()
    )
    if not mentees:
        return []

    mentee_ids = [m.id for m in mentees]
    all_logs = db.query(AttendanceLog).filter(AttendanceLog.student_user_id.in_(mentee_ids)).all()
    all_marks = (
        db.query(StudentMark)
        .filter(StudentMark.student_user_id.in_(mentee_ids), StudentMark.is_published.is_(True))
        .all()
    )

    logs_by_stu: dict[int, list[AttendanceLog]] = {}
    for l in all_logs:
        logs_by_stu.setdefault(l.student_user_id, []).append(l)

    marks_by_stu: dict[int, list[StudentMark]] = {}
    for mk in all_marks:
        marks_by_stu.setdefault(mk.student_user_id, []).append(mk)

    result = []
    for s in mentees:
        s_logs = logs_by_stu.get(s.id, [])
        total_att = len(s_logs)
        attended = sum(1 for l in s_logs if l.status in ("Present", "On Duty"))
        att_pct = round((attended / total_att) * 100.0, 1) if total_att > 0 else None

        s_marks = marks_by_stu.get(s.id, [])
        marks_pct = round(sum(m.percentage for m in s_marks) / len(s_marks), 1) if s_marks else None

        alerts: list[str] = []
        if att_pct is not None and att_pct < 75.0:
            alerts.append("Low Attendance (< 75%)")
        if marks_pct is not None and marks_pct < 50.0:
            alerts.append("Academic Alert (< 50%)")

        result.append(
            {
                "id": s.id,
                "full_name": s.full_name,
                "usn": s.usn or s.username,
                "email": s.email,
                "department_code": s.department_code,
                "semester": s.semester or 1,
                "attendance_percentage": att_pct,
                "overall_marks_percentage": marks_pct,
                "alerts": alerts,
                "status_label": "Needs Attention" if alerts else "Good Standing",
            }
        )
    return result


def _assert_assigned_mentor(db: Session, mentor: User, student_id: int) -> User:
    student = db.query(User).filter(User.id == student_id, User.role == "student").first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")
    if student.mentor_id != mentor.id:
        record_audit_event(
            db,
            actor_user_id=mentor.id,
            actor_role=mentor.role,
            action="unauthorized_mentee_access_blocked",
            entity_type="user",
            entity_id=str(student_id),
            details={"mentor_id": mentor.id, "actual_mentor_id": student.mentor_id},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only view detailed reports for students assigned to you as mentees.",
        )
    return student


@router.get("/faculty/my-mentees/{student_id}")
def get_mentee_detailed_report(
    student_id: int,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    student = _assert_assigned_mentor(db, current_user, student_id)
    profile = compute_student_academic_profile(db, student=student, published_only=True)

    # Subject-wise attendance from AttendanceLog for enrolled courses
    enrolled_courses = (
        db.query(Course)
        .join(StudentCourseEnrollment, StudentCourseEnrollment.course_id == Course.id)
        .filter(StudentCourseEnrollment.student_user_id == student.id)
        .order_by(Course.semester.asc(), Course.code.asc())
        .all()
    )
    logs = db.query(AttendanceLog).filter(AttendanceLog.student_user_id == student.id).all()
    logs_by_course: dict[int, list[AttendanceLog]] = {}
    for l in logs:
        logs_by_course.setdefault(l.course_id, []).append(l)

    subject_attendance = []
    att_pcts: list[float] = []
    for c in enrolled_courses:
        c_logs = logs_by_course.get(c.id, [])
        tot = len(c_logs)
        pres = sum(1 for l in c_logs if l.status == "Present")
        od = sum(1 for l in c_logs if l.status == "On Duty")
        abs_c = sum(1 for l in c_logs if l.status == "Absent")
        att = pres + od
        pct = round((att / tot) * 100.0, 1) if tot > 0 else None
        if pct is not None:
            att_pcts.append(pct)
        subject_attendance.append(
            {
                "course_id": c.id,
                "course_code": c.code,
                "course_name": c.name,
                "total_classes": tot,
                "attended_classes": att,
                "absent_classes": abs_c,
                "on_duty_classes": od,
                "percentage": pct,
                "below_75": pct is not None and pct < 75.0,
            }
        )

    overall_att_pct = round(sum(att_pcts) / len(att_pcts), 1) if att_pcts else profile["attendance_percentage"]

    subject_performance = [
        {
            **m,
            "grade": _grade_for_pct(m["percentage"]),
        }
        for m in profile["marks"]
    ]

    activities = (
        db.query(ExtracurricularActivity)
        .filter(ExtracurricularActivity.student_user_id == student.id)
        .order_by(ExtracurricularActivity.created_at.desc())
        .all()
    )

    session_remarks = (
        db.query(MentoringSessionRemark)
        .filter(MentoringSessionRemark.student_user_id == student.id)
        .order_by(MentoringSessionRemark.session_date.desc(), MentoringSessionRemark.created_at.desc())
        .all()
    )
    mentor_ids = {r.mentor_user_id for r in session_remarks if r.mentor_user_id}
    mentor_name_map = (
        {m.id: m.full_name for m in db.query(User).filter(User.id.in_(mentor_ids)).all()}
        if mentor_ids
        else {}
    )

    alerts: list[str] = []
    if overall_att_pct is not None and overall_att_pct < 75.0:
        alerts.append(f"Low overall attendance warning ({overall_att_pct}% < 75% benchmark).")
    for sa in subject_attendance:
        if sa["below_75"]:
            alerts.append(f"Attendance shortage in {sa['course_code']} ({sa['percentage']}%).")
    if profile["overall_performance"] is not None and profile["overall_performance"] < 50.0:
        alerts.append(f"Academic performance alert (Overall {profile['overall_performance']}% < 50%).")

    return {
        "student": {
            "id": student.id,
            "full_name": student.full_name,
            "usn": student.usn or student.username,
            "email": student.email,
            "department_code": student.department_code,
            "semester": student.semester or 1,
        },
        "overall_summary": {
            "academic_status": "Needs Attention" if alerts else profile["academic_status"],
            "overall_attendance_percentage": overall_att_pct,
            "overall_marks_percentage": profile["overall_performance"],
            "total_subjects": len(enrolled_courses) or profile["total_subjects"],
            "alerts": alerts,
        },
        "subject_performance": subject_performance,
        "attendance_breakdown": subject_attendance,
        "extracurricular_activities": [
            {
                "id": a.id,
                "activity_name": a.activity_name,
                "category": a.category,
                "role_or_achievement": a.role_or_achievement,
                "event_date": a.event_date.isoformat() if a.event_date else None,
                "remarks": a.remarks,
            }
            for a in activities
        ],
        "mentoring_remarks": [
            {
                "id": r.id,
                "session_date": r.session_date.isoformat(),
                "topic": r.topic,
                "remarks": r.remarks,
                "action_items": r.action_items,
                "follow_up_date": r.follow_up_date.isoformat() if r.follow_up_date else None,
                "mentor_name": mentor_name_map.get(r.mentor_user_id, current_user.full_name),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in session_remarks
        ],
    }


@router.post("/faculty/my-mentees/{student_id}/activities", status_code=status.HTTP_201_CREATED)
def add_mentee_extracurricular(
    student_id: int,
    payload: ExtracurricularCreateRequest,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    student = _assert_assigned_mentor(db, current_user, student_id)
    act = ExtracurricularActivity(
        student_user_id=student.id,
        activity_name=payload.activity_name.strip(),
        category=payload.category,
        role_or_achievement=payload.role_or_achievement.strip(),
        event_date=payload.event_date,
        remarks=payload.remarks.strip() if payload.remarks else None,
    )
    db.add(act)
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="extracurricular_added",
        entity_type="extracurricular_activity",
        entity_id=student.usn or str(student.id),
        details={"activity": act.activity_name, "category": act.category},
    )
    db.commit()
    db.refresh(act)
    return {
        "id": act.id,
        "activity_name": act.activity_name,
        "category": act.category,
        "role_or_achievement": act.role_or_achievement,
        "event_date": act.event_date.isoformat() if act.event_date else None,
        "remarks": act.remarks,
    }


@router.post("/faculty/my-mentees/{student_id}/remarks", status_code=status.HTTP_201_CREATED)
def add_mentee_session_remark(
    student_id: int,
    payload: MentoringRemarkCreateRequest,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    student = _assert_assigned_mentor(db, current_user, student_id)
    remark = MentoringSessionRemark(
        student_user_id=student.id,
        mentor_user_id=current_user.id,
        session_date=payload.session_date or date.today(),
        topic=payload.topic.strip() if payload.topic and payload.topic.strip() else None,
        remarks=payload.remarks.strip(),
        action_items=payload.action_items.strip() if payload.action_items and payload.action_items.strip() else None,
        follow_up_date=payload.follow_up_date,
    )
    db.add(remark)
    db.flush()

    create_notification(
        db,
        user_id=student.id,
        title="New Mentoring Session Remark",
        message=f"{current_user.full_name} added remarks from your mentoring session on {remark.session_date.isoformat()}.",
        notification_type="mentoring_remark",
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="mentoring_remark_added",
        entity_type="mentoring_session_remark",
        entity_id=str(remark.id),
        details={
            "student_id": student.id,
            "student_usn": student.usn or student.username,
            "session_date": remark.session_date.isoformat(),
            "topic": remark.topic,
        },
    )
    db.commit()
    db.refresh(remark)
    return {
        "id": remark.id,
        "session_date": remark.session_date.isoformat(),
        "topic": remark.topic,
        "remarks": remark.remarks,
        "action_items": remark.action_items,
        "follow_up_date": remark.follow_up_date.isoformat() if remark.follow_up_date else None,
        "mentor_name": current_user.full_name,
        "created_at": remark.created_at.isoformat() if remark.created_at else None,
    }


@router.delete("/faculty/my-mentees/{student_id}/remarks/{remark_id}", status_code=status.HTTP_200_OK)
def delete_mentee_session_remark(
    student_id: int,
    remark_id: int,
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    student = _assert_assigned_mentor(db, current_user, student_id)
    remark = (
        db.query(MentoringSessionRemark)
        .filter(
            MentoringSessionRemark.id == remark_id,
            MentoringSessionRemark.student_user_id == student.id,
        )
        .first()
    )
    if not remark:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mentoring remark not found.")
    db.delete(remark)
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="mentoring_remark_deleted",
        entity_type="mentoring_session_remark",
        entity_id=str(remark_id),
        details={"student_id": student.id, "student_usn": student.usn or student.username},
    )
    db.commit()
    return {"deleted": True, "id": remark_id}
