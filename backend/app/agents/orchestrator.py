import time
import uuid
from typing import Any, TypedDict
from langgraph.graph import END, StateGraph
from sqlalchemy.orm import Session

from app.agents.audit_agent import record_agent_activity, record_audit_event
from app.agents.knowledge_agent import answer_knowledge_query
from app.agents.notification_agent import notify_workflow_created
from app.agents.request_agent import understand_request
from app.agents.verification_agent import verify_student_request
from app.agents.workflow_agent import (
    create_certificate_workflow,
    create_complaint_workflow,
    create_leave_workflow,
)
from app.models.models import Attendance, Student, User


class OrchestratorState(TypedDict, total=False):
    trace_id: str
    message: str
    conversation_history: list[dict[str, str]]
    current_user_id: int
    intent: str
    extracted_fields: dict[str, Any]
    needs_follow_up: bool
    missing_fields: list[str]
    follow_up_question: str
    verification_valid: bool
    verification_errors: list[str]
    verification_warnings: list[str]
    verification_checks: list[str]
    request_created: bool
    request_id: int | None
    request_code: str | None
    workflow_status: str | None
    reply: str
    sources: list[dict[str, Any]]
    agent_trace: list[dict[str, Any]]
    execution_mode: str


def run_multi_agent_orchestration(
    db: Session,
    *,
    current_user: User,
    message: str,
    conversation_history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """
    Central LangGraph Multi-Agent Orchestrator coordinating:
    1. Request Understanding Agent
    2. Verification Agent / Knowledge Retrieval Agent / DB Inquiry
    3. Workflow Orchestration Agent
    4. Notification Agent
    5. Audit Agent
    """
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"

    def node_understand(state: OrchestratorState) -> OrchestratorState:
        res = understand_request(state["message"], state.get("conversation_history"))
        step = {
            "agent_name": "Request Understanding Agent",
            "action": "classify_and_extract",
            "status": "needs_input" if res["needs_follow_up"] else "success",
            "summary": f"Intent={res['intent']}, extracted={list(res['extracted_fields'].keys())}",
            "execution_mode": res["execution_mode"],
            "duration_ms": res["duration_ms"],
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=step["agent_name"],
            action=step["action"],
            user_id=current_user.id,
            input_summary=state["message"],
            output_summary=step["summary"],
            status=step["status"],
            execution_mode=res["execution_mode"],
            duration_ms=res["duration_ms"],
        )
        return {
            **state,
            "intent": res["intent"],
            "extracted_fields": res["extracted_fields"],
            "needs_follow_up": res["needs_follow_up"],
            "missing_fields": res["missing_fields"],
            "follow_up_question": res["follow_up_question"],
            "execution_mode": res["execution_mode"],
            "agent_trace": [*state.get("agent_trace", []), step],
        }

    def route_after_understand(state: OrchestratorState) -> str:
        if state.get("needs_follow_up"):
            return "follow_up"
        intent = state.get("intent")
        if intent == "attendance_inquiry":
            return "attendance_lookup"
        if intent in {"knowledge_query", "fee_inquiry"}:
            return "knowledge_rag"
        return "verify_workflow"

    def node_follow_up(state: OrchestratorState) -> OrchestratorState:
        return {
            **state,
            "reply": state["follow_up_question"],
            "request_created": False,
        }

    def node_attendance_lookup(state: OrchestratorState) -> OrchestratorState:
        t0 = time.perf_counter()
        if current_user.role != "student":
            reply = (
                "Attendance inquiries in the assistant show personal student course records. "
                "Please use the Attendance Management page to view or update departmental student attendance."
            )
            status = "warning"
        else:
            student = db.query(Student).filter(Student.user_id == current_user.id).first()
            rows = db.query(Attendance).filter(Attendance.student_id == student.id).all() if student else []
            if not rows:
                reply = "No attendance records were found for your student profile in the database."
            else:
                lines = [
                    f"- **{r.course_code} ({r.course_name})**: {r.attended_classes}/{r.total_classes} classes (**{r.percentage:.1f}%**)"
                    + (" — Below 75% threshold" if r.percentage < 75.0 else "")
                    for r in rows
                ]
                avg = sum(r.percentage for r in rows) / len(rows)
                reply = f"Here are your current semester attendance records (Overall average: **{avg:.1f}%**):\n\n" + "\n".join(lines)
            status = "success"

        dur = int((time.perf_counter() - t0) * 1000)
        step = {
            "agent_name": "Verification Agent",
            "action": "authenticated_attendance_lookup",
            "status": status,
            "summary": "Queried student attendance records from authenticated database profile.",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=step["agent_name"],
            action=step["action"],
            user_id=current_user.id,
            input_summary="attendance_inquiry",
            output_summary=step["summary"],
            status=status,
            execution_mode="deterministic_fallback",
            duration_ms=dur,
        )
        return {
            **state,
            "reply": reply,
            "request_created": False,
            "agent_trace": [*state.get("agent_trace", []), step],
        }

    def node_knowledge_rag(state: OrchestratorState) -> OrchestratorState:
        rag = answer_knowledge_query(db, state["message"])
        step = {
            "agent_name": "Knowledge Retrieval Agent",
            "action": "rag_policy_search",
            "status": "success" if rag["found"] else "warning",
            "summary": f"Retrieved {len(rag['sources'])} policy section(s) (found={rag['found']}).",
            "execution_mode": rag["execution_mode"],
            "duration_ms": rag["duration_ms"],
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=step["agent_name"],
            action=step["action"],
            user_id=current_user.id,
            input_summary=state["message"],
            output_summary=step["summary"],
            status=step["status"],
            execution_mode=rag["execution_mode"],
            duration_ms=rag["duration_ms"],
        )
        return {
            **state,
            "reply": rag["answer"],
            "sources": rag["sources"],
            "request_created": False,
            "execution_mode": rag["execution_mode"],
            "agent_trace": [*state.get("agent_trace", []), step],
        }

    def node_verify(state: OrchestratorState) -> OrchestratorState:
        ver = verify_student_request(
            db,
            current_user=current_user,
            intent=state["intent"],
            payload=state["extracted_fields"],
        )
        summary = (
            f"Valid={ver.is_valid}; checks={len(ver.checks_performed)}; "
            f"errors={ver.errors}; warnings={ver.warnings}"
        )
        step = {
            "agent_name": "Verification Agent",
            "action": "verify_identity_and_policy",
            "status": "success" if ver.is_valid else "warning",
            "summary": summary,
            "execution_mode": "deterministic_fallback",
            "duration_ms": ver.duration_ms,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=step["agent_name"],
            action=step["action"],
            user_id=current_user.id,
            input_summary=f"intent={state['intent']}",
            output_summary=summary,
            status=step["status"],
            execution_mode="deterministic_fallback",
            duration_ms=ver.duration_ms,
        )
        return {
            **state,
            "verification_valid": ver.is_valid,
            "verification_errors": ver.errors,
            "verification_warnings": ver.warnings,
            "verification_checks": ver.checks_performed,
            "agent_trace": [*state.get("agent_trace", []), step],
        }

    def route_after_verify(state: OrchestratorState) -> str:
        return "execute_workflow" if state.get("verification_valid") else "verification_failed"

    def node_verification_failed(state: OrchestratorState) -> OrchestratorState:
        err_list = "\n".join(f"- {e}" for e in state.get("verification_errors", []))
        record_audit_event(
            db,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            action="workflow_verification_rejected",
            entity_type="assistant_request",
            details={"intent": state["intent"], "errors": state.get("verification_errors", [])},
        )
        return {
            **state,
            "request_created": False,
            "reply": f"Your request could not be submitted due to verification checks:\n\n{err_list}",
        }

    def node_execute_workflow(state: OrchestratorState) -> OrchestratorState:
        t0 = time.perf_counter()
        student = db.query(Student).filter(Student.user_id == current_user.id).first()
        notes = "; ".join(state.get("verification_warnings") or ["All verification checks passed."])

        intent = state["intent"]
        if intent == "leave_application":
            req, assignee = create_leave_workflow(db, student=student, payload=state["extracted_fields"], verification_notes=notes)
        elif intent == "complaint_registration":
            req, assignee = create_complaint_workflow(db, student=student, payload=state["extracted_fields"], verification_notes=notes)
        else:
            req, assignee = create_certificate_workflow(db, student=student, payload=state["extracted_fields"], verification_notes=notes)

        dur = int((time.perf_counter() - t0) * 1000)
        wf_step = {
            "agent_name": "Workflow Orchestration Agent",
            "action": f"create_{req.request_type}_task",
            "status": "success",
            "summary": f"Created {req.request_code} in status '{req.status}', assigned to {assignee.full_name if assignee else 'Department Queue'}.",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=wf_step["agent_name"],
            action=wf_step["action"],
            user_id=current_user.id,
            request_id=req.id,
            input_summary=f"intent={intent}",
            output_summary=wf_step["summary"],
            status="success",
            execution_mode="deterministic_fallback",
            duration_ms=dur,
        )

        # Notification Agent
        t_notif = time.perf_counter()
        notifs = notify_workflow_created(db, request_obj=req, student_user=current_user, assignee_user=assignee)
        dur_notif = int((time.perf_counter() - t_notif) * 1000)
        notif_step = {
            "agent_name": "Notification Agent",
            "action": "dispatch_workflow_notifications",
            "status": "success",
            "summary": f"Created {len(notifs)} in-app notification(s) for {req.request_code}.",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur_notif,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=notif_step["agent_name"],
            action=notif_step["action"],
            user_id=current_user.id,
            request_id=req.id,
            output_summary=notif_step["summary"],
            status="success",
            execution_mode="deterministic_fallback",
            duration_ms=dur_notif,
        )

        # Audit Agent
        t_audit = time.perf_counter()
        record_audit_event(
            db,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            action=f"{req.request_type}_request_submitted",
            entity_type="request",
            entity_id=req.request_code,
            details={"request_id": req.id, "status": req.status, "assigned_to": assignee.full_name if assignee else None, "trace_id": trace_id},
        )
        dur_audit = int((time.perf_counter() - t_audit) * 1000)
        audit_step = {
            "agent_name": "Audit Agent",
            "action": "record_submission_audit",
            "status": "success",
            "summary": f"Recorded audit event for {req.request_code}.",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur_audit,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=audit_step["agent_name"],
            action=audit_step["action"],
            user_id=current_user.id,
            request_id=req.id,
            output_summary=audit_step["summary"],
            status="success",
            execution_mode="deterministic_fallback",
            duration_ms=dur_audit,
        )

        warning_note = ""
        if state.get("verification_warnings"):
            warning_note = "\n\nPolicy Notices:\n" + "\n".join(f"- {w}" for w in state["verification_warnings"])

        reply = (
            f"Your **{req.request_type}** request has been verified and saved to the database.\n\n"
            f"- **Request ID:** `{req.request_code}`\n"
            f"- **Current Status:** `{req.status}`\n"
            f"- **Assigned Reviewer:** {assignee.full_name if assignee else 'Department Queue'}\n"
            f"- **Summary:** {req.ai_summary}"
            f"{warning_note}"
        )

        return {
            **state,
            "request_created": True,
            "request_id": req.id,
            "request_code": req.request_code,
            "workflow_status": req.status,
            "reply": reply,
            "agent_trace": [*state.get("agent_trace", []), wf_step, notif_step, audit_step],
        }

    graph = StateGraph(OrchestratorState)
    graph.add_node("understand_request", node_understand)
    graph.add_node("follow_up", node_follow_up)
    graph.add_node("attendance_lookup", node_attendance_lookup)
    graph.add_node("knowledge_rag", node_knowledge_rag)
    graph.add_node("verify_workflow", node_verify)
    graph.add_node("verification_failed", node_verification_failed)
    graph.add_node("execute_workflow", node_execute_workflow)

    graph.set_entry_point("understand_request")
    graph.add_conditional_edges(
        "understand_request",
        route_after_understand,
        {
            "follow_up": "follow_up",
            "attendance_lookup": "attendance_lookup",
            "knowledge_rag": "knowledge_rag",
            "verify_workflow": "verify_workflow",
        },
    )
    graph.add_conditional_edges(
        "verify_workflow",
        route_after_verify,
        {
            "execute_workflow": "execute_workflow",
            "verification_failed": "verification_failed",
        },
    )
    graph.add_edge("follow_up", END)
    graph.add_edge("attendance_lookup", END)
    graph.add_edge("knowledge_rag", END)
    graph.add_edge("verification_failed", END)
    graph.add_edge("execute_workflow", END)

    compiled = graph.compile()
    final_state = compiled.invoke(
        {
            "trace_id": trace_id,
            "message": message,
            "conversation_history": conversation_history or [],
            "current_user_id": current_user.id,
            "agent_trace": [],
            "sources": [],
            "request_created": False,
            "needs_follow_up": False,
            "missing_fields": [],
            "execution_mode": "deterministic_fallback",
        }
    )
    db.commit()

    return {
        "trace_id": trace_id,
        "intent": final_state.get("intent", "knowledge_query"),
        "reply": final_state.get("reply", ""),
        "needs_follow_up": final_state.get("needs_follow_up", False),
        "missing_fields": final_state.get("missing_fields", []),
        "request_created": final_state.get("request_created", False),
        "request_id": final_state.get("request_id"),
        "request_code": final_state.get("request_code"),
        "workflow_status": final_state.get("workflow_status"),
        "sources": final_state.get("sources", []),
        "agent_trace": final_state.get("agent_trace", []),
        "execution_mode": final_state.get("execution_mode", "deterministic_fallback"),
    }
