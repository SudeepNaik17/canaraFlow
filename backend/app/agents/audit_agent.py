import json
from typing import Any, Optional
from sqlalchemy.orm import Session

from app.models.models import AgentLog, AuditLog


def record_agent_activity(
    db: Session,
    *,
    trace_id: str,
    agent_name: str,
    action: str,
    user_id: Optional[int] = None,
    request_id: Optional[int] = None,
    input_summary: Optional[str] = None,
    output_summary: Optional[str] = None,
    status: str = "success",
    execution_mode: str = "deterministic_fallback",
    duration_ms: int = 0,
) -> AgentLog:
    """Persist a structured execution trace entry for an individual AI agent."""
    entry = AgentLog(
        trace_id=trace_id,
        request_id=request_id,
        user_id=user_id,
        agent_name=agent_name,
        action=action,
        input_summary=(input_summary or "")[:1000],
        output_summary=(output_summary or "")[:1500],
        status=status,
        execution_mode=execution_mode,
        duration_ms=max(0, int(duration_ms)),
    )
    db.add(entry)
    db.flush()
    return entry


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
    """Persist an immutable institutional audit log entry."""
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
