from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.agents.portal_orchestrator import run_portal_orchestration
from app.database.session import get_db
from app.models.models import AgentLog, User
from app.schemas.schemas import AgentLogOut, AssistantChatRequest, AssistantChatResponse
from app.security.auth import get_current_user

router = APIRouter(prefix="/api", tags=["AI Multi-Agent Assistant"])


@router.post("/assistant/chat", response_model=AssistantChatResponse)
def chat_with_portal_assistant(
    payload: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = run_portal_orchestration(
        db,
        current_user=current_user,
        message=payload.message,
        conversation_history=payload.conversation_history,
    )
    return AssistantChatResponse(**result)


@router.get("/monitoring/agent-logs", response_model=list[AgentLogOut])
def list_agent_logs(
    limit: int = 100,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(AgentLog)
    if current_user.role in ("student", "faculty"):
        query = query.filter(AgentLog.user_id == current_user.id)
    return query.order_by(AgentLog.created_at.desc()).limit(min(limit, 200)).all()
