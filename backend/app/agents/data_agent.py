import json
import time
from typing import Any

from sqlalchemy.orm import Session

from app.agents.academic_agents import compute_student_academic_profile
from app.config import get_settings
from app.models.models import Course, GrievanceRequest, TeacherCourseAssignment, User
from app.services.llm_client import INSTITUTIONAL_SYSTEM_PROMPT, generate_llm_text


def _build_role_scoped_snapshot(db: Session, user: User) -> dict[str, Any]:
    role = user.role
    dept = user.department_code

    if role == "hod":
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
        mentors_data = []
        for f in faculty_list:
            mentees = [s for s in students if s.mentor_id == f.id]
            mentors_data.append(
                {
                    "id": f.id,
                    "full_name": f.full_name,
                    "faculty_id": f.faculty_id or f.username,
                    "email": f.email,
                    "designation": f.designation,
                    "mentee_count": len(mentees),
                    "mentees": [
                        {"full_name": m.full_name, "usn": m.usn or m.username, "semester": m.semester}
                        for m in mentees
                    ],
                }
            )
        unassigned = [
            {"full_name": s.full_name, "usn": s.usn or s.username, "semester": s.semester}
            for s in students
            if not s.mentor_id or s.mentor_id not in faculty_map
        ]
        dept_requests = (
            db.query(GrievanceRequest)
            .filter(GrievanceRequest.assigned_department == dept)
            .order_by(GrievanceRequest.created_at.desc())
            .limit(15)
            .all()
        )
        return {
            "scope": f"HOD ({dept} Department)",
            "total_faculty_mentors": len(faculty_list),
            "total_students": len(students),
            "unassigned_students_count": len(unassigned),
            "mentors": mentors_data,
            "unassigned_students": unassigned,
            "recent_department_requests": [
                {
                    "request_code": r.request_code,
                    "requester": r.requester_name,
                    "role": r.requester_role,
                    "category": r.category,
                    "sub_type": r.sub_type,
                    "status": r.status,
                }
                for r in dept_requests
            ],
        }

    if role == "faculty":
        mentees = (
            db.query(User)
            .filter(User.role == "student", User.mentor_id == user.id, User.is_active.is_(True))
            .order_by(User.usn.asc())
            .all()
        )
        assignments = (
            db.query(TeacherCourseAssignment, Course)
            .join(Course, TeacherCourseAssignment.course_id == Course.id)
            .filter(TeacherCourseAssignment.teacher_user_id == user.id)
            .all()
        )
        own_requests = (
            db.query(GrievanceRequest)
            .filter(GrievanceRequest.requester_user_id == user.id)
            .order_by(GrievanceRequest.created_at.desc())
            .limit(10)
            .all()
        )
        return {
            "scope": f"Faculty ({user.full_name}, {dept})",
            "assigned_mentees_count": len(mentees),
            "mentees": [
                {
                    "full_name": m.full_name,
                    "usn": m.usn or m.username,
                    "email": m.email,
                    "semester": m.semester,
                }
                for m in mentees
            ],
            "assigned_courses": [
                {"code": c.code, "name": c.name, "semester": c.semester, "department": c.department_code}
                for _, c in assignments
            ],
            "my_requests": [
                {"request_code": r.request_code, "sub_type": r.sub_type, "status": r.status}
                for r in own_requests
            ],
        }

    if role == "student":
        mentor = db.query(User).filter(User.id == user.mentor_id).first() if user.mentor_id else None
        profile = compute_student_academic_profile(db, user)
        own_requests = (
            db.query(GrievanceRequest)
            .filter(GrievanceRequest.requester_user_id == user.id)
            .order_by(GrievanceRequest.created_at.desc())
            .limit(10)
            .all()
        )
        return {
            "scope": f"Student ({user.full_name}, {user.usn or user.username}, {dept})",
            "assigned_mentor": (
                {"full_name": mentor.full_name, "email": mentor.email, "designation": mentor.designation}
                if mentor
                else None
            ),
            "attendance_percentage": profile.get("attendance_percentage"),
            "overall_performance": profile.get("overall_performance"),
            "academic_status": profile.get("academic_status"),
            "total_subjects": profile.get("total_subjects"),
            "my_requests": [
                {"request_code": r.request_code, "sub_type": r.sub_type, "status": r.status}
                for r in own_requests
            ],
        }

    # Admin scope
    active_users = db.query(User).filter(User.is_active.is_(True)).all()
    role_counts: dict[str, int] = {}
    for u in active_users:
        role_counts[u.role] = role_counts.get(u.role, 0) + 1
    recent_reqs = (
        db.query(GrievanceRequest)
        .order_by(GrievanceRequest.created_at.desc())
        .limit(15)
        .all()
    )
    return {
        "scope": "Administration (All Departments)",
        "active_user_counts_by_role": role_counts,
        "recent_requests": [
            {
                "request_code": r.request_code,
                "requester": r.requester_name,
                "role": r.requester_role,
                "department": r.department_code,
                "category": r.category,
                "status": r.status,
            }
            for r in recent_reqs
        ],
    }


def _format_deterministic_summary(snapshot: dict[str, Any]) -> str:
    lines = [f"**Live Institutional Data ({snapshot.get('scope', 'Portal')})**"]
    if "mentors" in snapshot:
        lines.append(
            f"- Faculty Mentors: **{snapshot['total_faculty_mentors']}** | "
            f"Department Students: **{snapshot['total_students']}** | "
            f"Unassigned: **{snapshot['unassigned_students_count']}**"
        )
        for m in snapshot["mentors"]:
            lines.append(
                f"  - **{m['full_name']}** ({m['faculty_id']}) — {m['designation'] or 'Faculty'} · "
                f"{m['mentee_count']} mentee(s)"
            )
    elif "mentees" in snapshot:
        lines.append(f"- Assigned Mentees: **{snapshot['assigned_mentees_count']}**")
        for m in snapshot["mentees"]:
            lines.append(f"  - **{m['full_name']}** ({m['usn']}, Sem {m['semester']})")
    elif "academic_status" in snapshot:
        lines.append(
            f"- Academic Status: **{snapshot['academic_status']}** | "
            f"Attendance: **{snapshot['attendance_percentage']}%** | "
            f"Overall: **{snapshot['overall_performance']}%**"
        )
        if snapshot.get("assigned_mentor"):
            mt = snapshot["assigned_mentor"]
            lines.append(f"- Assigned Mentor: **{mt['full_name']}** ({mt['email']})")
    else:
        lines.append(f"- Active Users by Role: `{snapshot.get('active_user_counts_by_role', {})}`")
    return "\n".join(lines)


def answer_data_query(db: Session, user: User, question: str) -> dict[str, Any]:
    """Role-scoped Institutional Data Agent: queries live DB records permitted for the user's role."""
    start = time.perf_counter()
    snapshot = _build_role_scoped_snapshot(db, user)
    settings = get_settings()

    if settings.llm_configured:
        prompt = (
            "You are the CampusFlow Institutional Data Agent.\n"
            "Answer the user's question using ONLY the verified live database snapshot below.\n"
            "Do NOT invent names, IDs, counts, or records not present in the JSON.\n"
            "Format lists cleanly (bullet points or concise table) so the user can read them easily.\n\n"
            f"Live Database Snapshot ({snapshot.get('scope')}):\n"
            f"{json.dumps(snapshot, indent=2)}\n\n"
            f"User Question: {question}"
        )
        text_out, llm_mode = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
        if text_out and llm_mode:
            return {
                "answer": text_out,
                "execution_mode": llm_mode,
                "duration_ms": int((time.perf_counter() - start) * 1000),
                "scope": snapshot.get("scope", user.role),
            }

    return {
        "answer": _format_deterministic_summary(snapshot),
        "execution_mode": "deterministic_fallback",
        "duration_ms": int((time.perf_counter() - start) * 1000),
        "scope": snapshot.get("scope", user.role),
    }
