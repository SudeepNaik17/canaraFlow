import os
import tempfile
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

TEST_DB_FILE = Path(tempfile.gettempdir()) / "college_portal_test.db"
if TEST_DB_FILE.exists():
    TEST_DB_FILE.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_FILE.as_posix()}"

from app.database.session import Base, engine as app_engine, get_db  # noqa: E402
from app.database.seed import seed_database  # noqa: E402
from app.main import app  # noqa: E402

engine = create_engine(os.environ["DATABASE_URL"], connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    with TestClient(app) as c:
        yield c

    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    app_engine.dispose()
    if TEST_DB_FILE.exists():
        try:
            TEST_DB_FILE.unlink()
        except PermissionError:
            pass


def portal_login(client: TestClient, identifier: str, password: str, portal_role: str) -> str:
    resp = client.post(
        "/api/auth/login",
        json={"identifier": identifier, "password": password, "portal_role": portal_role},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_01_four_separate_login_portals_enforce_role(client: TestClient):
    # Student trying to login via HOD portal -> 403
    bad = client.post(
        "/api/auth/login",
        json={"identifier": "student.cse@college.edu", "password": "Student@123", "portal_role": "hod"},
    )
    assert bad.status_code == 403

    # Valid logins for all 4 portals (using both email and username)
    assert portal_login(client, "1MS22CS045", "Student@123", "student")
    assert portal_login(client, "faculty.cse@college.edu", "Faculty@123", "faculty")
    assert portal_login(client, "hod.cse@college.edu", "Hod@123", "hod")
    assert portal_login(client, "admin@college.edu", "Admin@123", "admin")


def test_02_forgot_password_flow(client: TestClient):
    verify = client.post(
        "/api/auth/forgot-password",
        json={"identifier": "student.aiml@college.edu", "portal_role": "student"},
    )
    assert verify.status_code == 200
    assert verify.json()["status"] == "verified"

    reset = client.post(
        "/api/auth/forgot-password",
        json={"identifier": "student.aiml@college.edu", "portal_role": "student", "new_password": "NewStudent@123"},
    )
    assert reset.status_code == 200
    assert portal_login(client, "student.aiml@college.edu", "NewStudent@123", "student")


def test_03_automatic_routing_and_department_isolation(client: TestClient):
    stu_aiml = portal_login(client, "student.aiml@college.edu", "NewStudent@123", "student")
    fac_aiml = portal_login(client, "faculty.aiml@college.edu", "Faculty@123", "faculty")
    hod_cse = portal_login(client, "hod.cse@college.edu", "Hod@123", "hod")
    hod_aiml = portal_login(client, "hod.aiml@college.edu", "Hod@123", "hod")

    f_date = (date.today() + timedelta(days=5)).isoformat()
    t_date = (date.today() + timedelta(days=6)).isoformat()

    # AIML student leave with supporting file -> routes ONLY to AIML HOD
    stu_req = client.post(
        "/api/requests",
        headers=headers(stu_aiml),
        data={
            "category": "leave_permission",
            "department_code": "AIML",
            "sub_type": "Permission",
            "request_kind": "Permission",
            "from_date": f_date,
            "to_date": t_date,
            "description": "Participating in national AI hackathon.",
        },
        files={"supporting_doc": ("invite.txt", b"Official Hackathon Invitation", "text/plain")},
    )
    assert stu_req.status_code == 201, stu_req.text
    stu_data = stu_req.json()
    assert stu_data["assigned_authority"] == "HOD"
    assert stu_data["assigned_department"] == "AIML"
    assert stu_data["supporting_doc_name"] == "invite.txt"

    # AIML faculty leave -> routes ONLY to AIML HOD
    fac_req = client.post(
        "/api/requests",
        headers=headers(fac_aiml),
        data={
            "category": "leave_permission",
            "department_code": "AIML",
            "sub_type": "Leave",
            "request_kind": "Leave",
            "from_date": f_date,
            "to_date": t_date,
            "description": "Attending IEEE conference in Bengaluru.",
        },
    )
    assert fac_req.status_code == 201
    assert fac_req.json()["assigned_department"] == "AIML"

    # CSE HOD cannot view or decide AIML student's request -> 403
    cse_read = client.get(f"/api/requests/{stu_data['id']}", headers=headers(hod_cse))
    assert cse_read.status_code == 403
    cse_decide = client.post(
        f"/api/requests/{stu_data['id']}/decision",
        headers=headers(hod_cse),
        data={"new_status": "Approved", "remarks": "Unauthorized"},
    )
    assert cse_decide.status_code == 403

    # AIML HOD approves with remarks
    aiml_approve = client.post(
        f"/api/requests/{stu_data['id']}/decision",
        headers=headers(hod_aiml),
        data={"new_status": "Approved", "remarks": "Approved for hackathon participation."},
    )
    assert aiml_approve.status_code == 200
    assert aiml_approve.json()["status"] == "Approved"
    assert aiml_approve.json()["remarks"] == "Approved for hackathon participation."


def test_04_fee_document_and_salary_routing_to_administration(client: TestClient):
    stu_cse = portal_login(client, "student.cse@college.edu", "Student@123", "student")
    fac_cse = portal_login(client, "faculty.cse@college.edu", "Faculty@123", "faculty")
    hod_cse = portal_login(client, "hod.cse@college.edu", "Hod@123", "hod")
    admin_tok = portal_login(client, "admin@college.edu", "Admin@123", "admin")

    # Student Fee Issue -> Administration
    fee_resp = client.post(
        "/api/requests",
        headers=headers(stu_cse),
        data={
            "category": "fee_issue",
            "department_code": "CSE",
            "sub_type": "Fee payment confirmation",
            "description": "Online NEFT fee paid, portal still shows pending.",
        },
    )
    assert fee_resp.status_code == 201
    assert fee_resp.json()["assigned_authority"] == "Administration"

    # Student Document Request -> Administration
    doc_resp = client.post(
        "/api/requests",
        headers=headers(stu_cse),
        data={
            "category": "document_request",
            "department_code": "CSE",
            "sub_type": "Study Certificate",
            "description": "Need official study certificate for scholarship.",
        },
    )
    assert doc_resp.status_code == 201
    doc_id = doc_resp.json()["id"]
    assert doc_resp.json()["assigned_authority"] == "Administration"

    # Faculty Salary Issue -> Administration
    fac_sal = client.post(
        "/api/requests",
        headers=headers(fac_cse),
        data={
            "category": "salary_issue",
            "department_code": "CSE",
            "sub_type": "Salary not credited",
            "description": "November salary credit delayed.",
        },
    )
    assert fac_sal.status_code == 201
    assert fac_sal.json()["assigned_authority"] == "Administration"

    # HOD Salary Issue -> Administration
    hod_sal = client.post(
        "/api/requests",
        headers=headers(hod_cse),
        data={
            "category": "salary_issue",
            "department_code": "CSE",
            "sub_type": "Other salary-related grievances",
            "description": "Research grant reimbursement pending.",
        },
    )
    assert hod_sal.status_code == 201
    assert hod_sal.json()["assigned_authority"] == "Administration"

    # Administration completes Student Document Request and uploads response document
    complete = client.post(
        f"/api/requests/{doc_id}/decision",
        headers=headers(admin_tok),
        data={"new_status": "Completed", "remarks": "Study certificate issued and attached."},
        files={"response_doc": ("study_certificate.pdf", b"%PDF-1.4\n%Signed Certificate", "application/pdf")},
    )
    assert complete.status_code == 200
    assert complete.json()["status"] == "Completed"
    assert complete.json()["response_doc_name"] == "study_certificate.pdf"

    # Student can download the uploaded certificate
    dl = client.get(f"/api/requests/{doc_id}/download/response", headers=headers(stu_cse))
    assert dl.status_code == 200
    assert dl.content.startswith(b"%PDF-1.4")

    # Student notifications reflect updates
    notifs = client.get("/api/notifications", headers=headers(stu_cse)).json()
    assert any("Completed" in n["title"] for n in notifs)


def test_05_ai_multi_agent_assistant_routing_and_rag(client: TestClient):
    stu_cse = portal_login(client, "student.cse@college.edu", "Student@123", "student")
    fac_aiml = portal_login(client, "faculty.aiml@college.edu", "Faculty@123", "faculty")
    admin_tok = portal_login(client, "admin@college.edu", "Admin@123", "admin")

    # 1. Incomplete leave request -> asks follow-up question without creating DB row
    t1 = client.post(
        "/api/assistant/chat",
        headers=headers(stu_cse),
        json={"message": "I want to apply for leave", "conversation_history": []},
    ).json()
    assert t1["needs_follow_up"] is True
    assert t1["request_created"] is False

    # 2. Multi-turn follow-up -> creates GrievanceRequest routed to CSE HOD
    f_date = (date.today() + timedelta(days=12)).isoformat()
    t_date = (date.today() + timedelta(days=13)).isoformat()
    t2 = client.post(
        "/api/assistant/chat",
        headers=headers(stu_cse),
        json={
            "message": f"from {f_date} to {t_date} due to high fever",
            "conversation_history": [
                {"role": "user", "content": "I want to apply for leave"},
                {"role": "assistant", "content": t1["reply"]},
            ],
        },
    ).json()
    assert t2["request_created"] is True
    assert t2["assigned_authority"] == "HOD"
    assert t2["assigned_department"] == "CSE"
    assert any(s["agent_name"] == "Workflow Routing Agent" for s in t2["agent_trace"])

    # 3. Faculty salary grievance via AI Assistant -> routes to Administration
    fac_chat = client.post(
        "/api/assistant/chat",
        headers=headers(fac_aiml),
        json={"message": "My November salary has not been credited yet", "conversation_history": []},
    ).json()
    assert fac_chat["request_created"] is True
    assert fac_chat["assigned_authority"] == "Administration"

    # 4. RAG policy query
    rag = client.post(
        "/api/assistant/chat",
        headers=headers(stu_cse),
        json={"message": "What is the minimum attendance policy for semester exams?", "conversation_history": []},
    ).json()
    assert rag["intent"] == "knowledge_query"
    assert len(rag["sources"]) >= 1

    # 5. Agent logs recorded
    logs = client.get("/api/monitoring/agent-logs", headers=headers(admin_tok)).json()
    assert len(logs) >= 5


def test_06_bulk_student_creation_password_change_and_marks_workflow(client: TestClient):
    admin_tok = portal_login(client, "admin@college.edu", "Admin@123", "admin")
    hod_aiml_tok = portal_login(client, "hod.aiml@college.edu", "Hod@123", "hod")
    hod_cse_tok = portal_login(client, "hod.cse@college.edu", "Hod@123", "hod")

    # 1. Admin previews bulk student CSV (1 valid AIML student, 1 invalid duplicate email)
    csv_bytes = (
        b"Student Name|USN|Email|Password|Department|Semester\n"
        b"Rahul Kumar|4CE23AI001|rahul.ai@college.edu|Temp@123|AIML|4\n"
        b"Bad Duplicate|4CE23AI002|student.cse@college.edu|Temp@456|CSE|4\n"
    )
    prev = client.post(
        "/api/admin/students/bulk-preview",
        headers=headers(admin_tok),
        files={"file": ("students.csv", csv_bytes, "text/csv")},
    )
    assert prev.status_code == 200, prev.text
    assert prev.json()["valid_count"] == 1
    assert prev.json()["invalid_count"] == 1

    valid_rows = [r for r in prev.json()["rows"] if r["is_valid"]]
    conf = client.post(
        "/api/admin/students/bulk-confirm",
        headers=headers(admin_tok),
        json={"filename": "students.csv", "rows": valid_rows},
    )
    assert conf.status_code == 201, conf.text
    assert conf.json()["success_count"] == 1
    rahul_id = conf.json()["created"][0]["id"]

    # 2. Newly created student logs in -> must_change_password is True -> changes password
    login_resp = client.post(
        "/api/auth/login",
        json={"identifier": "4CE23AI001", "password": "Temp@123", "portal_role": "student"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["must_change_password"] is True
    rahul_tok = login_resp.json()["access_token"]

    ch_resp = client.post(
        "/api/auth/change-password",
        headers=headers(rahul_tok),
        json={"current_password": "Temp@123", "new_password": "RahulSecure@99"},
    )
    assert ch_resp.status_code == 200
    assert ch_resp.json()["must_change_password"] is False
    rahul_tok = portal_login(client, "rahul.ai@college.edu", "RahulSecure@99", "student")

    # 3. Department isolation: CSE HOD cannot view AIML student Rahul -> 403
    cse_students = client.get("/api/hod/students", headers=headers(hod_cse_tok)).json()
    assert all(s["department_code"] == "CSE" for s in cse_students)
    forbidden = client.get(f"/api/hod/students/{rahul_id}", headers=headers(hod_cse_tok))
    assert forbidden.status_code == 403

    # AIML HOD sees Rahul
    aiml_detail = client.get(f"/api/hod/students/{rahul_id}", headers=headers(hod_aiml_tok))
    assert aiml_detail.status_code == 200
    assert aiml_detail.json()["usn"] == "4CE23AI001"

    # 4. AIML HOD gets Semester 4 course and uploads marks CSV
    courses = client.get("/api/academic/courses?semester=4", headers=headers(hod_aiml_tok)).json()
    assert len(courses) >= 1
    ml_course = courses[0]

    marks_csv = (
        b"USN|Student Name|Marks Obtained|Maximum Marks\n"
        b"4CE23AI001|Rahul Kumar|42|50\n"
        b"UNKNOWN99|Ghost|60|50\n"
    )
    m_prev = client.post(
        "/api/hod/marks/preview",
        headers=headers(hod_aiml_tok),
        data={
            "academic_year": "2026-2027",
            "semester": "4",
            "course_id": str(ml_course["id"]),
            "assessment_type": "Internal Assessment 1",
        },
        files={"file": ("marks.csv", marks_csv, "text/csv")},
    )
    assert m_prev.status_code == 200, m_prev.text
    assert m_prev.json()["valid_count"] == 1
    assert m_prev.json()["invalid_count"] == 1

    valid_marks = [r for r in m_prev.json()["rows"] if r["is_valid"]]
    m_conf = client.post(
        "/api/hod/marks/confirm",
        headers=headers(hod_aiml_tok),
        json={
            "filename": "marks.csv",
            "academic_year": "2026-2027",
            "semester": 4,
            "course_id": ml_course["id"],
            "assessment_type": "Internal Assessment 1",
            "rows": valid_marks,
        },
    )
    assert m_conf.status_code == 201, m_conf.text
    batch_id = m_conf.json()["batch_id"]
    assert m_conf.json()["is_published"] is False

    # 5. Before publishing, Rahul does NOT see the marks
    pre_perf = client.get("/api/student/academic-performance", headers=headers(rahul_tok)).json()
    assert len(pre_perf["marks"]) == 0

    # 6. AIML HOD publishes marks -> Rahul now sees them
    pub = client.post(f"/api/hod/marks/publish/{batch_id}", headers=headers(hod_aiml_tok))
    assert pub.status_code == 200
    assert pub.json()["is_published"] is True

    post_perf = client.get("/api/student/academic-performance", headers=headers(rahul_tok)).json()
    assert len(post_perf["marks"]) == 1
    assert post_perf["marks"][0]["marks_obtained"] == 42.0
    assert post_perf["marks"][0]["percentage"] == 84.0

    # 7. Performance Monitoring Agent returns analytics
    analytics = client.get("/api/hod/department-analytics", headers=headers(hod_aiml_tok)).json()
    assert analytics["department_code"] == "AIML"
    assert analytics["total_students"] >= 2


def test_07_admin_individual_create_and_delete_student_faculty_hod(client: TestClient):
    admin_tok = portal_login(client, "admin@college.edu", "Admin@123", "admin")

    # Create individual Student, Faculty, and HOD accounts
    stu = client.post(
        "/api/admin/users",
        headers=headers(admin_tok),
        json={
            "full_name": "Kiran Kumar",
            "email": "kiran.is@college.edu",
            "password": "TempUser@123",
            "role": "student",
            "department_code": "IS",
            "usn": "4CE23IS099",
            "semester": 4,
        },
    )
    assert stu.status_code == 201, stu.text
    stu_id = stu.json()["id"]

    fac = client.post(
        "/api/admin/users",
        headers=headers(admin_tok),
        json={
            "full_name": "Prof. Meenakshi",
            "email": "meenakshi.ec@college.edu",
            "password": "TempUser@123",
            "role": "faculty",
            "department_code": "EC",
            "faculty_id": "FAC-EC-501",
        },
    )
    assert fac.status_code == 201, fac.text
    fac_id = fac.json()["id"]

    hod = client.post(
        "/api/admin/users",
        headers=headers(admin_tok),
        json={
            "full_name": "Dr. Vivek Hegde",
            "email": "vivek.hod.is@college.edu",
            "password": "TempUser@123",
            "role": "hod",
            "department_code": "IS",
            "faculty_id": "HOD-IS-02",
        },
    )
    assert hod.status_code == 201, hod.text
    hod_id = hod.json()["id"]

    # Verify newly created users can log in on their respective portals
    assert portal_login(client, "kiran.is@college.edu", "TempUser@123", "student")
    assert portal_login(client, "FAC-EC-501", "TempUser@123", "faculty")
    assert portal_login(client, "HOD-IS-02", "TempUser@123", "hod")

    # Delete all three accounts
    for uid in (stu_id, fac_id, hod_id):
        del_resp = client.delete(f"/api/admin/users/{uid}", headers=headers(admin_tok))
        assert del_resp.status_code == 200, del_resp.text

    # Deleted user can no longer log in
    bad_login = client.post(
        "/api/auth/login",
        json={"identifier": "kiran.is@college.edu", "password": "TempUser@123", "portal_role": "student"},
    )
    assert bad_login.status_code == 401


def test_08_faculty_attendance_marks_and_student_my_academics(client: TestClient):
    fac_cse = portal_login(client, "faculty.cse@college.edu", "Faculty@123", "faculty")
    fac_aiml = portal_login(client, "faculty.aiml@college.edu", "Faculty@123", "faculty")
    stu_cse = portal_login(client, "student.cse@college.edu", "Student@123", "student")

    # 1. CSE Faculty gets assigned CSE courses
    cse_courses = client.get("/api/faculty/assigned-courses", headers=headers(fac_cse)).json()
    assert len(cse_courses) >= 1
    assert all(c["department_code"] == "CSE" for c in cse_courses)
    cse_course_id = cse_courses[0]["id"]

    # AIML Faculty cannot access CSE course -> 403
    unauth = client.get(f"/api/faculty/courses/{cse_course_id}/attendance", headers=headers(fac_aiml))
    assert unauth.status_code == 403

    # 2. CSE Faculty loads enrolled students and marks attendance
    att_view = client.get(f"/api/faculty/courses/{cse_course_id}/attendance", headers=headers(fac_cse)).json()
    assert len(att_view["students"]) >= 1
    stu_id = att_view["students"][0]["student_user_id"]

    today_str = date.today().isoformat()
    save_att = client.post(
        f"/api/faculty/courses/{cse_course_id}/attendance",
        headers=headers(fac_cse),
        json={"attendance_date": today_str, "records": [{"student_user_id": stu_id, "status": "Present"}]},
    )
    assert save_att.status_code == 200, save_att.text
    assert save_att.json()["statistics"]["total_sessions"] == 1

    # Edit same date to On Duty (upsert prevents duplicate)
    edit_att = client.post(
        f"/api/faculty/courses/{cse_course_id}/attendance",
        headers=headers(fac_cse),
        json={"attendance_date": today_str, "records": [{"student_user_id": stu_id, "status": "On Duty"}]},
    )
    assert edit_att.status_code == 200
    assert edit_att.json()["statistics"]["total_sessions"] == 1

    # 3. CSE Faculty saves marks (rejects > max_marks, accepts valid)
    bad_marks = client.post(
        f"/api/faculty/courses/{cse_course_id}/marks",
        headers=headers(fac_cse),
        json={
            "academic_year": "2026-2027",
            "assessment_type": "Internal Assessment 1",
            "maximum_marks": 50,
            "records": [{"student_user_id": stu_id, "marks_obtained": 55}],
        },
    )
    assert bad_marks.status_code == 400

    save_marks = client.post(
        f"/api/faculty/courses/{cse_course_id}/marks",
        headers=headers(fac_cse),
        json={
            "academic_year": "2026-2027",
            "assessment_type": "Internal Assessment 1",
            "maximum_marks": 50,
            "records": [{"student_user_id": stu_id, "marks_obtained": 44}],
        },
    )
    assert save_marks.status_code == 200, save_marks.text

    # 4. Student cannot modify attendance/marks -> 403
    stu_write = client.post(
        f"/api/faculty/courses/{cse_course_id}/attendance",
        headers=headers(stu_cse),
        json={"attendance_date": today_str, "records": [{"student_user_id": stu_id, "status": "Present"}]},
    )
    assert stu_write.status_code == 403

    # 5. Student opens My Academics and sees updated attendance and marks
    my_acad = client.get("/api/student/my-academics", headers=headers(stu_cse))
    assert my_acad.status_code == 200, my_acad.text
    body = my_acad.json()
    matched_att = [a for a in body["attendance"] if a["course_id"] == cse_course_id][0]
    assert matched_att["total_classes"] == 1
    assert matched_att["on_duty_classes"] == 1
    assert matched_att["percentage"] == 100.0
    assert any(m["course_id"] == cse_course_id and m["marks_obtained"] == 44.0 for m in body["marks"])


def test_09_hod_mentor_allocation_and_faculty_my_mentees(client: TestClient):
    hod_cse = portal_login(client, "hod.cse@college.edu", "Hod@123", "hod")
    fac_cse = portal_login(client, "faculty.cse@college.edu", "Faculty@123", "faculty")
    fac_aiml = portal_login(client, "faculty.aiml@college.edu", "Faculty@123", "faculty")
    stu_cse = portal_login(client, "student.cse@college.edu", "Student@123", "student")

    # Non-HOD cannot allocate mentors -> 403
    unauth_alloc = client.get("/api/hod/mentors-overview", headers=headers(fac_cse))
    assert unauth_alloc.status_code == 403

    # 1. CSE HOD views unassigned students and faculty mentors
    ov = client.get("/api/hod/mentors-overview", headers=headers(hod_cse)).json()
    assert len(ov["faculty_mentors"]) >= 1
    assert len(ov["unassigned_students"]) >= 1
    mentor_id = ov["faculty_mentors"][0]["id"]
    stu_id = ov["unassigned_students"][0]["id"]

    # 2. CSE HOD allocates student to CSE faculty mentor
    alloc = client.post(
        "/api/hod/mentor-allocate",
        headers=headers(hod_cse),
        json={"mentor_user_id": mentor_id, "student_user_ids": [stu_id]},
    )
    assert alloc.status_code == 200, alloc.text
    assert alloc.json()["assigned_count"] == 1

    # 3. Assigned mentor sees mentee in My Mentees
    mentees = client.get("/api/faculty/my-mentees", headers=headers(fac_cse)).json()
    assert any(m["id"] == stu_id for m in mentees)

    # Unassigned faculty (AIML) cannot view CSE mentee's detailed report -> 403
    forbidden = client.get(f"/api/faculty/my-mentees/{stu_id}", headers=headers(fac_aiml))
    assert forbidden.status_code == 403

    # 4. Assigned mentor adds extracurricular activity and views detailed report
    act = client.post(
        f"/api/faculty/my-mentees/{stu_id}/activities",
        headers=headers(fac_cse),
        json={
            "activity_name": "Robotics & AI Club",
            "category": "Club",
            "role_or_achievement": "Core Technical Member",
        },
    )
    assert act.status_code == 201, act.text

    report = client.get(f"/api/faculty/my-mentees/{stu_id}", headers=headers(fac_cse)).json()
    assert report["student"]["id"] == stu_id
    assert len(report["subject_performance"]) >= 1
    assert report["subject_performance"][0]["grade"] in {"O", "A+", "A", "B+", "B", "C", "F"}
    assert len(report["attendance_breakdown"]) >= 1
    assert len(report["extracurricular_activities"]) == 1
    assert "overall_summary" in report

    # Student cannot access mentor-only endpoint -> 403
    stu_forbidden = client.get("/api/faculty/my-mentees", headers=headers(stu_cse))
    assert stu_forbidden.status_code == 403





