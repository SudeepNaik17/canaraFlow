from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import relationship

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


VALID_DEPARTMENTS = ("CSE", "AIML", "IS", "EC")
VALID_STATUSES = ("Submitted", "Pending", "In Progress", "Approved", "Rejected", "Completed")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(128), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, index=True)  # student | faculty | hod | admin
    department_code = Column(String(16), nullable=False, index=True)  # CSE | AIML | IS | EC | ADMIN
    usn = Column(String(64), nullable=True)
    faculty_id = Column(String(64), nullable=True)
    designation = Column(String(128), nullable=True)
    semester = Column(Integer, nullable=True)
    mentor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    must_change_password = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        CheckConstraint("role IN ('student', 'faculty', 'hod', 'admin')", name="ck_users_role"),
        CheckConstraint("department_code IN ('CSE', 'AIML', 'IS', 'EC', 'ADMIN')", name="ck_users_dept"),
        Index(
            "ix_users_active_role_dept",
            "role",
            "department_code",
            postgresql_where=text("is_active = true"),
        ),
    )

    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")


class GrievanceRequest(Base):
    __tablename__ = "grievance_requests"

    id = Column(Integer, primary_key=True, index=True)
    request_code = Column(String(32), unique=True, nullable=False, index=True)
    requester_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    requester_role = Column(String(32), nullable=False, index=True)
    requester_name = Column(String(255), nullable=False)
    requester_identifier = Column(String(64), nullable=False)
    department_code = Column(String(16), nullable=False, index=True)  # CSE | AIML | IS | EC
    semester_or_designation = Column(String(128), nullable=True)

    # leave_permission | fee_issue | document_request | salary_issue
    category = Column(String(64), nullable=False, index=True)
    sub_type = Column(String(128), nullable=False)
    request_kind = Column(String(32), nullable=True)  # Leave | Permission
    from_date = Column(Date, nullable=True)
    to_date = Column(Date, nullable=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)

    # Routing fields
    assigned_authority = Column(String(32), nullable=False, index=True)  # HOD | Administration
    assigned_department = Column(String(16), nullable=False, index=True)  # CSE | AIML | IS | EC | ADMIN
    assigned_to_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)

    # Status & review
    status = Column(String(32), nullable=False, default="Pending", index=True)
    remarks = Column(Text, nullable=True)
    ai_summary = Column(Text, nullable=True)

    # Uploaded files
    supporting_doc_name = Column(String(255), nullable=True)
    supporting_doc_path = Column(String(512), nullable=True)
    response_doc_name = Column(String(255), nullable=True)
    response_doc_path = Column(String(512), nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        CheckConstraint("department_code IN ('CSE', 'AIML', 'IS', 'EC')", name="ck_req_dept"),
        CheckConstraint(
            "category IN ('leave_permission', 'fee_issue', 'document_request', 'salary_issue')",
            name="ck_req_category",
        ),
        CheckConstraint("assigned_authority IN ('HOD', 'Administration')", name="ck_req_authority"),
        CheckConstraint(
            "status IN ('Submitted', 'Pending', 'In Progress', 'Approved', 'Rejected', 'Completed')",
            name="ck_req_status",
        ),
        Index("ix_req_auth_dept", "assigned_authority", "assigned_department"),
        Index("ix_req_auth_dept_status_created", "assigned_authority", "assigned_department", "status", "created_at"),
        Index("ix_req_requester_created", "requester_user_id", "created_at"),
        Index(
            "ix_req_active_queue",
            "assigned_authority",
            "assigned_department",
            "created_at",
            postgresql_where=text("status IN ('Submitted', 'Pending', 'In Progress')"),
        ),
    )

    requester = relationship("User", foreign_keys=[requester_user_id])
    assigned_to_user = relationship("User", foreign_keys=[assigned_to_user_id])
    history = relationship("RequestHistory", back_populates="request", cascade="all, delete-orphan", order_by="RequestHistory.created_at.asc()")


class RequestHistory(Base):
    __tablename__ = "request_history"

    id = Column(Integer, primary_key=True, index=True)
    request_id = Column(Integer, ForeignKey("grievance_requests.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name = Column(String(255), nullable=False)
    actor_role = Column(String(32), nullable=False)
    status = Column(String(32), nullable=False)
    remarks = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    request = relationship("GrievanceRequest", back_populates="history")

    __table_args__ = (
        Index("ix_req_history_req_created", "request_id", "created_at"),
        Index("ix_req_history_actor", "actor_user_id"),
    )


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    notification_type = Column(String(64), nullable=False, default="status_update")
    related_request_id = Column(Integer, ForeignKey("grievance_requests.id", ondelete="SET NULL"), nullable=True)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    user = relationship("User", back_populates="notifications")

    __table_args__ = (
        Index("ix_notif_user_created", "user_id", "created_at"),
        Index(
            "ix_notif_unread_user",
            "user_id",
            "created_at",
            postgresql_where=text("is_read = false"),
        ),
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_role = Column(String(32), nullable=False)
    action = Column(String(128), nullable=False, index=True)
    entity_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), nullable=True)
    details_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_audit_created_at", "created_at"),
    )


class InstitutionalDocument(Base):
    __tablename__ = "institutional_documents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    doc_code = Column(String(64), unique=True, nullable=False, index=True)
    category = Column(String(128), nullable=False, default="Policy")
    filename = Column(String(255), nullable=False)
    file_path = Column(String(512), nullable=False)
    file_type = Column(String(32), nullable=False)
    content_text = Column(Text, nullable=False)
    chunks_json = Column(Text, nullable=False)
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    indexed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AgentLog(Base):
    __tablename__ = "agent_logs"

    id = Column(Integer, primary_key=True, index=True)
    trace_id = Column(String(64), nullable=False, index=True)
    request_id = Column(Integer, ForeignKey("grievance_requests.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    agent_name = Column(String(64), nullable=False, index=True)
    action = Column(String(128), nullable=False)
    input_summary = Column(Text, nullable=True)
    output_summary = Column(Text, nullable=True)
    status = Column(String(32), nullable=False, default="success")
    execution_mode = Column(String(32), nullable=False, default="deterministic_fallback")
    duration_ms = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        Index("ix_agent_logs_user_created", "user_id", "created_at"),
        Index("ix_agent_logs_created_at", "created_at"),
    )


class Department(Base):
    __tablename__ = "departments"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(16), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    attendance_threshold = Column(Float, default=75.0, nullable=False)
    good_standing_pct = Column(Float, default=60.0, nullable=False)
    at_risk_pct = Column(Float, default=45.0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(32), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    department_code = Column(String(16), nullable=False, index=True)
    semester = Column(Integer, nullable=False, index=True)
    credits = Column(Integer, default=4, nullable=False)

    __table_args__ = (
        UniqueConstraint("code", "department_code", "semester", name="uq_course_dept_sem"),
        CheckConstraint("department_code IN ('CSE', 'AIML', 'IS', 'EC')", name="ck_course_dept"),
        CheckConstraint("semester >= 1 AND semester <= 8", name="ck_course_sem"),
    )


class StudentAttendance(Base):
    __tablename__ = "student_attendance"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    course_code = Column(String(32), nullable=False)
    course_name = Column(String(255), nullable=False)
    semester = Column(Integer, nullable=False)
    total_classes = Column(Integer, nullable=False, default=0)
    attended_classes = Column(Integer, nullable=False, default=0)
    percentage = Column(Float, nullable=False, default=0.0)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("student_user_id", "course_code", "semester", name="uq_stu_att_course_sem"),
        CheckConstraint("total_classes >= 0 AND attended_classes >= 0 AND attended_classes <= total_classes", name="ck_stu_att_counts"),
    )


class BulkUploadHistory(Base):
    __tablename__ = "bulk_upload_history"

    id = Column(Integer, primary_key=True, index=True)
    upload_type = Column(String(32), nullable=False, index=True)  # student_accounts | student_marks
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    department_code = Column(String(16), nullable=True, index=True)
    academic_year = Column(String(32), nullable=True)
    semester = Column(Integer, nullable=True)
    course_code = Column(String(32), nullable=True)
    assessment_type = Column(String(64), nullable=True)
    filename = Column(String(255), nullable=False)
    total_rows = Column(Integer, nullable=False, default=0)
    success_count = Column(Integer, nullable=False, default=0)
    failed_count = Column(Integer, nullable=False, default=0)
    summary_json = Column(Text, nullable=True)
    is_published = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class StudentMark(Base):
    __tablename__ = "student_marks"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    usn = Column(String(64), nullable=False, index=True)
    department_code = Column(String(16), nullable=False, index=True)
    academic_year = Column(String(32), nullable=False)
    semester = Column(Integer, nullable=False, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    course_code = Column(String(32), nullable=False)
    course_name = Column(String(255), nullable=False)
    assessment_type = Column(String(64), nullable=False)
    marks_obtained = Column(Float, nullable=False)
    maximum_marks = Column(Float, nullable=False)
    percentage = Column(Float, nullable=False)
    is_published = Column(Boolean, default=False, nullable=False, index=True)
    uploaded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    upload_batch_id = Column(Integer, ForeignKey("bulk_upload_history.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("student_user_id", "academic_year", "semester", "course_id", "assessment_type", name="uq_student_mark_entry"),
        CheckConstraint("marks_obtained >= 0 AND maximum_marks > 0 AND marks_obtained <= maximum_marks", name="ck_mark_bounds"),
        Index("ix_marks_student_pub_sem", "student_user_id", "is_published", "semester"),
        Index("ix_marks_uploaded_by", "uploaded_by_user_id"),
        Index("ix_marks_upload_batch", "upload_batch_id"),
        Index("ix_marks_published_student", "student_user_id", "semester", postgresql_where=text("is_published = true")),
    )


class TeacherCourseAssignment(Base):
    __tablename__ = "teacher_course_assignments"

    id = Column(Integer, primary_key=True, index=True)
    teacher_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    academic_year = Column(String(32), nullable=False, default="2026-2027")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("teacher_user_id", "course_id", "academic_year", name="uq_teacher_course_year"),
    )


class StudentCourseEnrollment(Base):
    __tablename__ = "student_course_enrollments"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    academic_year = Column(String(32), nullable=False, default="2026-2027")
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("student_user_id", "course_id", "academic_year", name="uq_student_course_year"),
    )


class AttendanceLog(Base):
    __tablename__ = "attendance_logs"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    attendance_date = Column(Date, nullable=False, index=True)
    status = Column(String(24), nullable=False)  # Present | Absent | On Duty
    marked_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("student_user_id", "course_id", "attendance_date", name="uq_attendance_student_course_date"),
        CheckConstraint("status IN ('Present', 'Absent', 'On Duty')", name="ck_attendance_log_status"),
        Index("ix_att_log_course_date", "course_id", "attendance_date"),
    )


class ExtracurricularActivity(Base):
    __tablename__ = "extracurricular_activities"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    activity_name = Column(String(255), nullable=False)
    category = Column(String(64), nullable=False)  # Club | Sports | Event | Achievement
    role_or_achievement = Column(String(255), nullable=False)
    event_date = Column(Date, nullable=True)
    remarks = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        CheckConstraint("category IN ('Club', 'Sports', 'Event', 'Achievement')", name="ck_extra_category"),
    )


class MentoringSessionRemark(Base):
    __tablename__ = "mentoring_session_remarks"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    mentor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    session_date = Column(Date, nullable=False, index=True)
    topic = Column(String(255), nullable=True)
    remarks = Column(Text, nullable=False)
    action_items = Column(Text, nullable=True)
    follow_up_date = Column(Date, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class StudentFeePayment(Base):
    __tablename__ = "student_fee_payments"

    id = Column(Integer, primary_key=True, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    fee_type = Column(String(32), nullable=False)  # college_fee | hostel_fee
    fee_title = Column(String(255), nullable=False)
    academic_year = Column(String(32), nullable=False, default="2026-2027")
    amount_inr = Column(Float, nullable=False)
    paid_amount_inr = Column(Float, nullable=False, default=0.0)
    status = Column(String(24), nullable=False, default="Pending", index=True)  # Pending | Paid
    razorpay_order_id = Column(String(128), nullable=True)
    razorpay_payment_id = Column(String(128), nullable=True)
    utr_number = Column(String(128), nullable=True)
    payment_method = Column(String(64), nullable=True)
    receipt_number = Column(String(64), nullable=True)
    paid_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("student_user_id", "fee_type", "academic_year", name="uq_stu_fee_type_year"),
        CheckConstraint("fee_type IN ('college_fee', 'hostel_fee')", name="ck_fee_type"),
        CheckConstraint("status IN ('Pending', 'Paid')", name="ck_fee_status"),
        CheckConstraint("amount_inr > 0", name="ck_fee_amount_pos"),
    )


class StudentFeeInstallment(Base):
    __tablename__ = "student_fee_installments"

    id = Column(Integer, primary_key=True, index=True)
    fee_payment_id = Column(Integer, ForeignKey("student_fee_payments.id", ondelete="CASCADE"), nullable=False, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    installment_no = Column(Integer, nullable=False, default=1)
    amount_inr = Column(Float, nullable=False)
    razorpay_order_id = Column(String(128), nullable=True)
    razorpay_payment_id = Column(String(128), nullable=True)
    utr_number = Column(String(128), nullable=True)
    payment_method = Column(String(64), nullable=True)
    receipt_number = Column(String(64), nullable=False)
    paid_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class InternshipListing(Base):
    __tablename__ = "internship_listings"

    id = Column(Integer, primary_key=True, index=True)
    company_name = Column(String(128), nullable=False)
    role_title = Column(String(160), nullable=False)
    category = Column(String(64), nullable=False)  # Software Engineering | AI/ML | Full-Stack | Data Science | Cloud/DevOps
    stipend = Column(String(64), nullable=False)
    duration = Column(String(64), nullable=False)
    location = Column(String(128), nullable=False, default="Bengaluru / Hybrid")
    tech_stack_json = Column(Text, nullable=False, default="[]")
    interview_duration_mins = Column(Integer, nullable=False, default=30)
    min_cgpa = Column(Float, nullable=False, default=6.5)
    eligible_branches = Column(String(128), nullable=False, default="CSE, AIML, IS, EC")
    package_lpa = Column(String(64), nullable=False, default="12 - 18 LPA PPO")
    description = Column(Text, nullable=False, default="")
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class InternshipApplication(Base):
    __tablename__ = "internship_applications"

    id = Column(Integer, primary_key=True, index=True)
    internship_id = Column(Integer, ForeignKey("internship_listings.id", ondelete="CASCADE"), nullable=False, index=True)
    student_user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(48), nullable=False, default="Not Applied", index=True)
    resume_filename = Column(String(255), nullable=True)
    resume_text = Column(Text, nullable=True)
    parsed_skills_json = Column(Text, nullable=True)
    parsed_projects_json = Column(Text, nullable=True)
    resume_summary = Column(Text, nullable=True)
    questions_json = Column(Text, nullable=True)
    problems_json = Column(Text, nullable=True)
    voice_qa_json = Column(Text, nullable=True)
    coding_submissions_json = Column(Text, nullable=True)
    proctoring_events_json = Column(Text, nullable=True)
    tab_switch_count = Column(Integer, default=0, nullable=False)
    paste_violation_count = Column(Integer, default=0, nullable=False)
    fullscreen_exit_count = Column(Integer, default=0, nullable=False)
    screen_share_stopped = Column(Boolean, default=False, nullable=False)
    voice_score = Column(Float, nullable=True)
    coding_score = Column(Float, nullable=True)
    integrity_score = Column(Float, nullable=True)
    total_score = Column(Float, nullable=True)
    integrity_status = Column(String(32), nullable=True)  # Clean | Warning | Cheating Detected
    final_verdict = Column(String(64), nullable=True)  # Qualified for Internship | Needs Improvement
    ai_feedback_json = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("internship_id", "student_user_id", name="uq_internship_student"),
    )
