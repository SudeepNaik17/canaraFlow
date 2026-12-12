from sqlalchemy.orm import Session

from app.models.models import Department, Faculty, Request, Student, User
from app.schemas.schemas import (
    ApprovalRecordOut,
    CertificateDetailsOut,
    ComplaintDetailsOut,
    LeaveDetailsOut,
    RequestOut,
    UserProfileOut,
)


def serialize_user_profile(db: Session, user: User) -> UserProfileOut:
    data = {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_active": user.is_active,
    }
    if user.role == "student":
        student = db.query(Student).filter(Student.user_id == user.id).first()
        if student:
            dept = db.query(Department).filter(Department.id == student.department_id).first()
            advisor_name = None
            if student.advisor_faculty_id:
                fac = db.query(Faculty).filter(Faculty.id == student.advisor_faculty_id).first()
                if fac and fac.user:
                    advisor_name = fac.user.full_name
            data.update(
                {
                    "roll_number": student.roll_number,
                    "department_id": student.department_id,
                    "department_name": dept.name if dept else None,
                    "department_code": dept.code if dept else None,
                    "semester": student.semester,
                    "academic_year": student.academic_year,
                    "enrollment_status": student.enrollment_status,
                    "fee_clear": student.fee_clear,
                    "disciplinary_clear": student.disciplinary_clear,
                    "advisor_name": advisor_name,
                }
            )
    elif user.role == "faculty":
        fac = db.query(Faculty).filter(Faculty.user_id == user.id).first()
        if fac:
            dept = db.query(Department).filter(Department.id == fac.department_id).first()
            data.update(
                {
                    "employee_id": fac.employee_id,
                    "department_id": fac.department_id,
                    "department_name": dept.name if dept else None,
                    "department_code": dept.code if dept else None,
                    "designation": fac.designation,
                }
            )
    return UserProfileOut(**data)


def serialize_request(req: Request) -> RequestOut:
    student_user = req.student.user if req.student else None
    leave_details = (
        LeaveDetailsOut(
            leave_type=req.leave_application.leave_type,
            start_date=req.leave_application.start_date,
            end_date=req.leave_application.end_date,
            total_days=req.leave_application.total_days,
            reason=req.leave_application.reason,
            supporting_doc_note=req.leave_application.supporting_doc_note,
        )
        if req.leave_application
        else None
    )
    complaint_details = (
        ComplaintDetailsOut(
            category=req.complaint.category,
            location=req.complaint.location,
            priority=req.complaint.priority,
            description=req.complaint.description,
            resolution_notes=req.complaint.resolution_notes,
            resolved_at=req.complaint.resolved_at,
        )
        if req.complaint
        else None
    )
    certificate_details = (
        CertificateDetailsOut(
            certificate_type=req.certificate_request.certificate_type,
            purpose=req.certificate_request.purpose,
            eligibility_verified=req.certificate_request.eligibility_verified,
            certificate_number=req.certificate_request.certificate_number,
            issued_at=req.certificate_request.issued_at,
        )
        if req.certificate_request
        else None
    )
    approvals = [
        ApprovalRecordOut(
            id=a.id,
            approver_user_id=a.approver_user_id,
            approver_name=a.approver.full_name if a.approver else None,
            approver_role=a.approver_role,
            decision=a.decision,
            comment=a.comment,
            decided_at=a.decided_at,
            created_at=a.created_at,
        )
        for a in req.approvals
    ]

    return RequestOut(
        id=req.id,
        request_code=req.request_code,
        student_id=req.student_id,
        student_name=student_user.full_name if student_user else None,
        student_roll_number=req.student.roll_number if req.student else None,
        request_type=req.request_type,
        title=req.title,
        description=req.description,
        status=req.status,
        department_id=req.department_id,
        department_name=req.department.name if req.department else None,
        assigned_to_user_id=req.assigned_to_user_id,
        assigned_to_name=req.assigned_to_user.full_name if req.assigned_to_user else None,
        priority=req.priority,
        ai_summary=req.ai_summary,
        verification_notes=req.verification_notes,
        created_at=req.created_at,
        updated_at=req.updated_at,
        leave_details=leave_details,
        complaint_details=complaint_details,
        certificate_details=certificate_details,
        approvals=approvals,
    )
