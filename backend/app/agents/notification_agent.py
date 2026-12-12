import logging
import smtplib
from email.message import EmailMessage
from typing import Optional
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.models import Notification, Request, User

logger = logging.getLogger(__name__)
settings = get_settings()


def _try_send_email(recipient_email: str, subject: str, body: str) -> bool:
    """Send optional SMTP notification only when SMTP credentials are configured."""
    if not settings.smtp_configured:
        return False
    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.SMTP_FROM
        msg["To"] = recipient_email
        msg.set_content(body)
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=5) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True
    except Exception as exc:
        logger.warning("SMTP delivery skipped due to error: %s", exc)
        return False


def create_notification(
    db: Session,
    *,
    user_id: int,
    title: str,
    message: str,
    notification_type: str = "workflow_update",
    related_request_id: Optional[int] = None,
    email_recipient: Optional[str] = None,
) -> Notification:
    notification = Notification(
        user_id=user_id,
        title=title,
        message=message,
        notification_type=notification_type,
        related_request_id=related_request_id,
        is_read=False,
    )
    db.add(notification)
    db.flush()

    if email_recipient:
        _try_send_email(email_recipient, f"[CampusFlow AI] {title}", message)

    return notification


def notify_workflow_created(
    db: Session,
    *,
    request_obj: Request,
    student_user: User,
    assignee_user: Optional[User],
) -> list[Notification]:
    created: list[Notification] = []
    created.append(
        create_notification(
            db,
            user_id=student_user.id,
            title=f"Request Submitted: {request_obj.request_code}",
            message=(
                f"Your {request_obj.request_type} request '{request_obj.title}' "
                f"has been verified and placed in '{request_obj.status}' status."
            ),
            notification_type="request_submitted",
            related_request_id=request_obj.id,
            email_recipient=student_user.email,
        )
    )

    if assignee_user:
        created.append(
            create_notification(
                db,
                user_id=assignee_user.id,
                title=f"Action Required: {request_obj.request_code}",
                message=(
                    f"New {request_obj.request_type} request from {student_user.full_name} "
                    f"('{request_obj.title}') requires your review."
                ),
                notification_type="approval_pending",
                related_request_id=request_obj.id,
                email_recipient=assignee_user.email,
            )
        )
    return created


def notify_workflow_decision(
    db: Session,
    *,
    request_obj: Request,
    student_user: User,
    decision: str,
    comment: Optional[str] = None,
) -> Notification:
    comment_part = f" Reviewer note: {comment}" if comment else ""
    return create_notification(
        db,
        user_id=student_user.id,
        title=f"Request {decision}: {request_obj.request_code}",
        message=(
            f"Your {request_obj.request_type} request '{request_obj.title}' "
            f"is now '{request_obj.status}'.{comment_part}"
        ),
        notification_type="decision_update",
        related_request_id=request_obj.id,
        email_recipient=student_user.email,
    )
