import json
from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy.orm import Session

from app.models.models import AuditLog, GrievanceRequest, Notification, RequestHistory, User


def record_audit_event(
    db: Session,
    *,
    actor_user_id: Optional[int],
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
) -> AuditLog:
    entry = AuditLog(
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details_json=json.dumps(details or {}, default=str),
    )
    db.add(entry)
    db.flush()
    return entry


def create_notification(
    db: Session,
    *,
    user_id: int,
    title: str,
    message: str,
    notification_type: str = "status_update",
    related_request_id: Optional[int] = None,
) -> Notification:
    n = Notification(
        user_id=user_id,
        title=title,
        message=message,
        notification_type=notification_type,
        related_request_id=related_request_id,
        is_read=False,
    )
    db.add(n)
    db.flush()
    return n


def generate_request_code(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    count = db.query(GrievanceRequest).count() + 1
    code = f"REQ-{year}-{count:04d}"
    while db.query(GrievanceRequest).filter(GrievanceRequest.request_code == code).first():
        count += 1
        code = f"REQ-{year}-{count:04d}"
    return code


def resolve_routing_target(
    db: Session,
    *,
    requester_role: str,
    category: str,
    department_code: str,
) -> tuple[str, str, Optional[User]]:
    """
    Automatic Request Routing Matrix:
    - Student + leave_permission -> Respective Department HOD
    - Student + fee_issue -> Administration
    - Student + document_request -> Administration
    - Faculty + leave_permission -> Respective Department HOD
    - Faculty + salary_issue -> Administration
    - HOD + salary_issue -> Administration
    """
    if category == "leave_permission" and requester_role in ("student", "faculty"):
        hod = (
            db.query(User)
            .filter(User.role == "hod", User.department_code == department_code, User.is_active.is_(True))
            .first()
        )
        return "HOD", department_code, hod

    admin = (
        db.query(User)
        .filter(User.role == "admin", User.is_active.is_(True))
        .order_by(User.id.asc())
        .first()
    )
    return "Administration", "ADMIN", admin


def add_request_history(
    db: Session,
    *,
    request_obj: GrievanceRequest,
    actor: User,
    status: str,
    remarks: Optional[str] = None,
) -> RequestHistory:
    item = RequestHistory(
        request_id=request_obj.id,
        actor_user_id=actor.id,
        actor_name=actor.full_name,
        actor_role=actor.role,
        status=status,
        remarks=remarks,
    )
    db.add(item)
    db.flush()
    return item
