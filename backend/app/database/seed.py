from datetime import date, timedelta
from sqlalchemy.orm import Session

from app.agents.knowledge_agent import sync_default_knowledge_base
from app.models.models import (
    Course,
    Department,
    GrievanceRequest,
    StudentCourseEnrollment,
    TeacherCourseAssignment,
    User,
)
from app.security.auth import hash_password
from app.services.routing import (
    add_request_history,
    create_notification,
    generate_request_code,
    record_audit_event,
    resolve_routing_target,
)


def seed_database(db: Session) -> None:
    sync_default_knowledge_base(db)

    if db.query(Department).count() == 0:
        db.add_all(
            [
                Department(code="CSE", name="Computer Science and Engineering", attendance_threshold=75.0, good_standing_pct=60.0, at_risk_pct=45.0),
                Department(code="AIML", name="Artificial Intelligence and Machine Learning", attendance_threshold=75.0, good_standing_pct=60.0, at_risk_pct=45.0),
                Department(code="IS", name="Information Science and Engineering", attendance_threshold=75.0, good_standing_pct=60.0, at_risk_pct=45.0),
                Department(code="EC", name="Electronics and Communication Engineering", attendance_threshold=75.0, good_standing_pct=60.0, at_risk_pct=45.0),
            ]
        )
        db.flush()

    if db.query(Course).count() == 0:
        course_defs = [
            # Semester 1 (for newly onboarded students)
            ("23MAT101", "Engineering Mathematics I", "CSE", 1, 4),
            ("23MAT101", "Engineering Mathematics I", "AIML", 1, 4),
            ("23MAT101", "Engineering Mathematics I", "IS", 1, 4),
            ("23MAT101", "Engineering Mathematics I", "EC", 1, 4),
            ("23POP102", "Python Programming", "CSE", 1, 4),
            ("23POP102", "Python Programming", "AIML", 1, 4),
            ("23POP102", "Python Programming", "IS", 1, 4),
            ("23EC103", "Basic Electronics", "EC", 1, 4),
            # Semester 4
            ("22AI401", "Machine Learning Foundations", "AIML", 4, 4),
            ("22AI402", "Database Management Systems", "AIML", 4, 4),
            ("22AI403", "Design & Analysis of Algorithms", "AIML", 4, 4),
            ("22CS401", "Design & Analysis of Algorithms", "CSE", 4, 4),
            ("22IS401", "Database Management Systems", "IS", 4, 4),
            ("22EC401", "Signals and Systems", "EC", 4, 4),
            # Semester 6
            ("22CS601", "Distributed Systems", "CSE", 6, 4),
            ("22CS602", "Compiler Design", "CSE", 6, 4),
            ("22CS603", "Database Management Systems", "CSE", 6, 4),
            ("22AI601", "Deep Learning", "AIML", 6, 4),
            ("22IS601", "Cloud Computing", "IS", 6, 4),
            ("22EC601", "VLSI Design", "EC", 6, 4),
        ]
        db.add_all([Course(code=c, name=n, department_code=d, semester=s, credits=cr) for c, n, d, s, cr in course_defs])
        db.flush()

    if db.query(User).count() > 0:
        return

    users = [
        # Administration
        User(
            email="admin@college.edu",
            username="admin_office",
            password_hash=hash_password("Admin@123"),
            full_name="Kavitha Deshmukh",
            role="admin",
            department_code="ADMIN",
            faculty_id="ADM-001",
            designation="Senior Administrative Officer",
        ),
        # 4 HODs (CSE, AIML, IS, EC)
        User(
            email="hod.cse@college.edu",
            username="hod_cse",
            password_hash=hash_password("Hod@123"),
            full_name="Dr. Rajeshwari Kulkarni",
            role="hod",
            department_code="CSE",
            faculty_id="HOD-CSE-01",
            designation="Professor & Head of Department (CSE)",
        ),
        User(
            email="hod.aiml@college.edu",
            username="hod_aiml",
            password_hash=hash_password("Hod@123"),
            full_name="Dr. Karthik Hegde",
            role="hod",
            department_code="AIML",
            faculty_id="HOD-AIML-01",
            designation="Professor & Head of Department (AIML)",
        ),
        User(
            email="hod.is@college.edu",
            username="hod_is",
            password_hash=hash_password("Hod@123"),
            full_name="Dr. Nandini Rao",
            role="hod",
            department_code="IS",
            faculty_id="HOD-IS-01",
            designation="Professor & Head of Department (IS)",
        ),
        User(
            email="hod.ec@college.edu",
            username="hod_ec",
            password_hash=hash_password("Hod@123"),
            full_name="Dr. Suresh Babu",
            role="hod",
            department_code="EC",
            faculty_id="HOD-EC-01",
            designation="Professor & Head of Department (EC)",
        ),
        # Students
        User(
            email="student.cse@college.edu",
            username="1MS22CS045",
            password_hash=hash_password("Student@123"),
            full_name="Aarav Sharma",
            role="student",
            department_code="CSE",
            usn="1MS22CS045",
            semester=6,
        ),
        User(
            email="student.aiml@college.edu",
            username="1MS22AI018",
            password_hash=hash_password("Student@123"),
            full_name="Diya Nair",
            role="student",
            department_code="AIML",
            usn="1MS22AI018",
            semester=4,
        ),
        # Faculty
        User(
            email="faculty.cse@college.edu",
            username="FAC-CSE-102",
            password_hash=hash_password("Faculty@123"),
            full_name="Prof. Arvind Menon",
            role="faculty",
            department_code="CSE",
            faculty_id="FAC-CSE-102",
            designation="Assistant Professor",
        ),
        User(
            email="faculty.aiml@college.edu",
            username="FAC-AIML-204",
            password_hash=hash_password("Faculty@123"),
            full_name="Dr. Sneha Verma",
            role="faculty",
            department_code="AIML",
            faculty_id="FAC-AIML-204",
            designation="Associate Professor",
        ),
    ]
    db.add_all(users)
    db.flush()

    stu_cse = db.query(User).filter(User.email == "student.cse@college.edu").first()
    stu_aiml = db.query(User).filter(User.email == "student.aiml@college.edu").first()
    fac_cse = db.query(User).filter(User.email == "faculty.cse@college.edu").first()
    fac_aiml = db.query(User).filter(User.email == "faculty.aiml@college.edu").first()
    hod_aiml = db.query(User).filter(User.email == "hod.aiml@college.edu").first()

    # Seed teacher course assignments & student course enrollments (zero fake attendance/marks)
    if fac_cse and db.query(TeacherCourseAssignment).count() == 0:
        cse_sem6 = db.query(Course).filter(Course.department_code == "CSE", Course.semester == 6).all()
        aiml_sem4 = db.query(Course).filter(Course.department_code == "AIML", Course.semester == 4).all()
        for c in cse_sem6[:2]:
            db.add(TeacherCourseAssignment(teacher_user_id=fac_cse.id, course_id=c.id, academic_year="2026-2027"))
        if fac_aiml:
            for c in aiml_sem4[:2]:
                db.add(TeacherCourseAssignment(teacher_user_id=fac_aiml.id, course_id=c.id, academic_year="2026-2027"))
        if stu_cse:
            for c in cse_sem6:
                db.add(StudentCourseEnrollment(student_user_id=stu_cse.id, course_id=c.id, academic_year="2026-2027"))
        if stu_aiml:
            for c in aiml_sem4:
                db.add(StudentCourseEnrollment(student_user_id=stu_aiml.id, course_id=c.id, academic_year="2026-2027"))
        db.flush()

    today = date.today()
    seed_specs = [
        {
            "user": stu_cse,
            "category": "leave_permission",
            "sub_type": "Leave",
            "request_kind": "Leave",
            "dept": "CSE",
            "from_date": today + timedelta(days=2),
            "to_date": today + timedelta(days=3),
            "title": "CSE Student Leave Request",
            "desc": "Attending technical symposium at NIT Surathkal.",
        },
        {
            "user": stu_cse,
            "category": "document_request",
            "sub_type": "Bonafide Certificate",
            "request_kind": None,
            "dept": "CSE",
            "from_date": None,
            "to_date": None,
            "title": "Bonafide Certificate Request",
            "desc": "Required for passport renewal verification.",
        },
        {
            "user": fac_cse,
            "category": "salary_issue",
            "sub_type": "Payslip requests",
            "request_kind": None,
            "dept": "CSE",
            "from_date": None,
            "to_date": None,
            "title": "Payslip Request (Nov 2026)",
            "desc": "Requesting signed monthly payslip for housing loan documentation.",
        },
        {
            "user": hod_aiml,
            "category": "salary_issue",
            "sub_type": "Salary discrepancies",
            "request_kind": None,
            "dept": "AIML",
            "from_date": None,
            "to_date": None,
            "title": "HOD Allowance Discrepancy",
            "desc": "Department head allowance for November cycle needs verification.",
        },
    ]

    for spec in seed_specs:
        u: User = spec["user"]
        auth, target_dept, assignee = resolve_routing_target(
            db,
            requester_role=u.role,
            category=spec["category"],
            department_code=spec["dept"],
        )
        req = GrievanceRequest(
            request_code=generate_request_code(db),
            requester_user_id=u.id,
            requester_role=u.role,
            requester_name=u.full_name,
            requester_identifier=u.usn or u.faculty_id or u.username,
            department_code=spec["dept"],
            semester_or_designation=f"Semester {u.semester}" if u.role == "student" else u.designation,
            category=spec["category"],
            sub_type=spec["sub_type"],
            request_kind=spec["request_kind"],
            from_date=spec["from_date"],
            to_date=spec["to_date"],
            title=spec["title"],
            description=spec["desc"],
            assigned_authority=auth,
            assigned_department=target_dept,
            assigned_to_user_id=assignee.id if assignee else None,
            status="Pending",
        )
        db.add(req)
        db.flush()

        add_request_history(db, request_obj=req, actor=u, status="Submitted", remarks="Request submitted.")
        add_request_history(
            db,
            request_obj=req,
            actor=u,
            status="Pending",
            remarks=f"Automatically routed to {auth} ({target_dept}).",
        )
        create_notification(
            db,
            user_id=u.id,
            title=f"Submitted: {req.request_code}",
            message=f"Your request '{req.title}' has been routed to {auth} ({target_dept}).",
            notification_type="request_submitted",
            related_request_id=req.id,
        )
        if assignee:
            create_notification(
                db,
                user_id=assignee.id,
                title=f"New Assigned Request: {req.request_code}",
                message=f"{u.full_name} ({u.role.upper()}, {spec['dept']}) submitted '{req.title}'.",
                notification_type="request_assigned",
                related_request_id=req.id,
            )
        record_audit_event(
            db,
            actor_user_id=u.id,
            actor_role=u.role,
            action="request_submitted",
            entity_type="grievance_request",
            entity_id=req.request_code,
            details={"assigned_authority": auth, "assigned_department": target_dept},
        )

    db.commit()
