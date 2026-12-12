from datetime import date, datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=255)
    password: str = Field(min_length=4, max_length=128)
    portal_role: Optional[str] = Field(default=None, pattern="^(student|faculty|hod|admin)$")


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=255)
    portal_role: Optional[str] = Field(default=None, pattern="^(student|faculty|hod|admin)$")
    new_password: Optional[str] = Field(default=None, min_length=6, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=4, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


class UserProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    username: str
    full_name: str
    role: str
    department_code: str
    usn: Optional[str] = None
    faculty_id: Optional[str] = None
    designation: Optional[str] = None
    semester: Optional[int] = None
    mentor_id: Optional[int] = None
    must_change_password: bool = False
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfileOut


class RequestHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_name: str
    actor_role: str
    status: str
    remarks: Optional[str] = None
    created_at: datetime


class GrievanceRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    request_code: str
    requester_user_id: int
    requester_role: str
    requester_name: str
    requester_identifier: str
    department_code: str
    semester_or_designation: Optional[str] = None
    category: str
    sub_type: str
    request_kind: Optional[str] = None
    from_date: Optional[date] = None
    to_date: Optional[date] = None
    title: str
    description: str
    assigned_authority: str
    assigned_department: str
    assigned_to_user_id: Optional[int] = None
    assigned_to_name: Optional[str] = None
    status: str
    remarks: Optional[str] = None
    ai_summary: Optional[str] = None
    supporting_doc_name: Optional[str] = None
    response_doc_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    history: list[RequestHistoryOut] = []


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    title: str
    message: str
    notification_type: str
    related_request_id: Optional[int] = None
    is_read: bool
    created_at: datetime


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: Optional[int] = None
    actor_role: str
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    details_json: Optional[str] = None
    created_at: datetime


class AssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=3000)
    conversation_history: list[dict[str, str]] = Field(default_factory=list)


class AgentStepTrace(BaseModel):
    agent_name: str
    action: str
    status: str
    summary: str
    execution_mode: str
    duration_ms: int


class AssistantChatResponse(BaseModel):
    trace_id: str
    intent: str
    reply: str
    needs_follow_up: bool = False
    missing_fields: list[str] = Field(default_factory=list)
    request_created: bool = False
    request_id: Optional[int] = None
    request_code: Optional[str] = None
    assigned_authority: Optional[str] = None
    assigned_department: Optional[str] = None
    workflow_status: Optional[str] = None
    sources: list[dict] = Field(default_factory=list)
    agent_trace: list[AgentStepTrace] = Field(default_factory=list)
    execution_mode: str = "deterministic_fallback"


class AgentLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trace_id: str
    request_id: Optional[int] = None
    user_id: Optional[int] = None
    agent_name: str
    action: str
    input_summary: Optional[str] = None
    output_summary: Optional[str] = None
    status: str
    execution_mode: str
    duration_ms: int
    created_at: datetime
