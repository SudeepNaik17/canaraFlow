import json
import re
import time
import uuid
from datetime import date, timedelta
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph
from sqlalchemy.orm import Session

from app.agents.audit_agent import record_agent_activity
from app.agents.data_agent import answer_data_query
from app.agents.knowledge_agent import answer_knowledge_query
from app.config import get_settings
from app.models.models import GrievanceRequest, User, VALID_DEPARTMENTS
from app.services.routing import (
    add_request_history,
    create_notification,
    generate_request_code,
    record_audit_event,
    resolve_routing_target,
)

settings = get_settings()

PORTAL_INTENTS = {
    "leave_permission",
    "fee_issue",
    "document_request",
    "salary_issue",
    "data_query",
    "knowledge_query",
}


class PortalOrchestratorState(TypedDict, total=False):
    trace_id: str
    message: str
    conversation_history: list[dict[str, str]]
    intent: str
    extracted_fields: dict[str, Any]
    needs_follow_up: bool
    missing_fields: list[str]
    follow_up_question: str
    verification_valid: bool
    verification_errors: list[str]
    request_created: bool
    request_id: int | None
    request_code: str | None
    assigned_authority: str | None
    assigned_department: str | None
    workflow_status: str | None
    reply: str
    sources: list[dict[str, Any]]
    agent_trace: list[dict[str, Any]]
    execution_mode: str


def _extract_dates(text: str) -> list[str]:
    found: list[str] = []
    for m in re.findall(r"\b(\d{4}-\d{2}-\d{2})\b", text):
        try:
            date.fromisoformat(m)
            found.append(m)
        except ValueError:
            pass
    if not found:
        for m in re.findall(r"\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b", text):
            d, mo, y = int(m[0]), int(m[1]), int(m[2])
            try:
                found.append(date(y, mo, d).isoformat())
            except ValueError:
                pass
    lower = text.lower()
    today = date.today()
    if not found:
        if "tomorrow" in lower:
            found.append((today + timedelta(days=1)).isoformat())
        elif "today" in lower:
            found.append(today.isoformat())
    days_match = re.search(r"\bfor\s+(\d{1,2})\s+days?\b", lower)
    if len(found) == 1 and days_match:
        n = max(1, min(30, int(days_match.group(1))))
        found.append((date.fromisoformat(found[0]) + timedelta(days=n - 1)).isoformat())
    return found


def _understand_portal_request(
    message: str,
    user: User,
    history: list[dict[str, str]],
) -> dict[str, Any]:
    t0 = time.perf_counter()
    recent_user = [h.get("content", "") for h in history[-4:] if h.get("role") == "user" and h.get("content")]
    combined = " | ".join([*recent_user, message]).strip()
    lower = combined.lower()
    cur_lower = message.lower()
    mode = "deterministic_fallback"

    # Classify intent
    is_policy_question = (
        ("?" in cur_lower or cur_lower.startswith(("what", "how", "when", "where", "can i", "do i", "is there")))
        and any(k in cur_lower for k in ["policy", "rule", "rules", "minimum", "criteria", "eligibility", "guideline", "how long", "condonation"])
    )
    is_data_query = any(
        k in cur_lower
        for k in [
            "mentor",
            "mentors",
            "mentee",
            "mentees",
            "faculty list",
            "student list",
            "students list",
            "unassigned",
            "my attendance",
            "my marks",
            "my performance",
            "my courses",
            "my requests",
            "pending requests",
            "incoming requests",
            "department requests",
            "how many students",
            "how many faculty",
            "give me",
            "show me",
            "list all",
            "list of",
        ]
    ) and not any(k in cur_lower for k in ["apply", "i need leave", "not credited", "bonafide", "certificate", "discrepancy"])

    if is_policy_question:
        intent = "knowledge_query"
    elif is_data_query:
        intent = "data_query"
    elif any(k in lower for k in ["salary", "payslip", "pay slip", "credited", "deduction", "allowance"]):
        intent = "salary_issue"
    elif any(k in lower for k in ["bonafide", "study certificate", "transfer certificate", "tc ", "certificate", "document"]):
        intent = "document_request"
    elif any(k in lower for k in ["fee", "receipt", "scholarship", "payment", "tuition"]):
        intent = "fee_issue"
    elif any(k in lower for k in ["leave", "permission", "absent", "sick", "fever", "conference", "hackathon"]):
        intent = "leave_permission"
    else:
        intent = "knowledge_query"

    extracted: dict[str, Any] = {
        "department_code": user.department_code if user.department_code in VALID_DEPARTMENTS else "CSE"
    }

    # Detect explicit department mention
    for dept in VALID_DEPARTMENTS:
        if re.search(rf"\b{dept.lower()}\b", lower):
            extracted["department_code"] = dept
            break

    if intent == "leave_permission":
        extracted["request_kind"] = "Permission" if "permission" in lower else "Leave"
        extracted["sub_type"] = extracted["request_kind"]
        dates = _extract_dates(combined)
        if len(dates) >= 2:
            extracted["from_date"] = dates[0]
            extracted["to_date"] = dates[1]
        elif len(dates) == 1:
            extracted["from_date"] = dates[0]
            if any(k in lower for k in ["1 day", "one day", "single day", "today", "tomorrow"]):
                extracted["to_date"] = dates[0]
        reason_match = re.search(r"(?:because|due to|for|reason[:\s]+)\s+([^.!?\n]{4,300})", combined, re.IGNORECASE)
        if reason_match and not re.fullmatch(r"\d+\s+days?", reason_match.group(1).strip(), re.IGNORECASE):
            extracted["description"] = reason_match.group(1).strip()
        elif len(combined) >= 15 and not any(
            p == re.sub(r"[^a-z\s]", "", lower).strip() for p in ["i want to apply for leave", "apply for leave", "request permission"]
        ):
            extracted["description"] = combined[:300]

    elif intent == "fee_issue":
        if "receipt" in lower:
            extracted["sub_type"] = "Fee receipt problems"
        elif "scholarship" in lower:
            extracted["sub_type"] = "Scholarship-related queries"
        elif "confirm" in lower:
            extracted["sub_type"] = "Fee payment confirmation"
        elif "payment" in lower:
            extracted["sub_type"] = "Fee payment issues"
        else:
            extracted["sub_type"] = "Other fee-related grievances"
        if len(message.strip()) >= 10:
            extracted["description"] = combined[:500]

    elif intent == "document_request":
        if "bonafide" in lower:
            extracted["sub_type"] = "Bonafide Certificate"
        elif "study" in lower:
            extracted["sub_type"] = "Study Certificate"
        elif "transfer" in lower or re.search(r"\btc\b", lower):
            extracted["sub_type"] = "Transfer Certificate"
        elif "receipt" in lower:
            extracted["sub_type"] = "Fee Receipt"
        else:
            extracted["sub_type"] = "Other official college documents"
        if len(message.strip()) >= 10:
            extracted["description"] = combined[:500]

    elif intent == "salary_issue":
        if "not credited" in lower or "credited" in lower or "pending" in lower:
            extracted["sub_type"] = "Salary not credited"
        elif "payslip" in lower or "pay slip" in lower:
            extracted["sub_type"] = "Payslip requests"
        elif "deduction" in lower:
            extracted["sub_type"] = "Salary deductions"
        elif "discrepanc" in lower or "mismatch" in lower:
            extracted["sub_type"] = "Salary discrepancies"
        else:
            extracted["sub_type"] = "Other salary-related grievances"
        if len(message.strip()) >= 10:
            extracted["description"] = combined[:500]

    # Optional LLM enhancement (Groq or Gemini)
    if settings.llm_configured:
        try:
            from app.services.llm_client import generate_llm_text

            prompt = (
                "You are the Request Understanding Agent for a College Grievance & Request Portal.\n"
                "Classify into one of: leave_permission, fee_issue, document_request, salary_issue, data_query, knowledge_query.\n"
                "Use data_query when the user asks to list, show, or retrieve live portal data (mentors, mentees, students, faculty, attendance, marks, requests, counts).\n"
                "Extract JSON fields: department_code (CSE|AIML|IS|EC), request_kind (Leave|Permission), "
                "sub_type, from_date (YYYY-MM-DD), to_date (YYYY-MM-DD), description.\n"
                "Return ONLY JSON with keys: intent, extracted_fields.\n"
                f"User role: {user.role}, User dept: {user.department_code}\n"
                f"History: {json.dumps(recent_user)}\nMessage: {message}"
            )
            text_out, llm_mode = generate_llm_text(prompt)
            if text_out:
                raw = re.sub(r"^```(?:json)?|```$", "", text_out, flags=re.MULTILINE).strip()
                parsed = json.loads(raw)
                if parsed.get("intent") in PORTAL_INTENTS:
                    intent = parsed["intent"]
                    for k, v in (parsed.get("extracted_fields") or {}).items():
                        if v is not None and str(v).strip():
                            extracted[k] = v
                    if llm_mode:
                        mode = llm_mode
        except Exception:
            pass

    missing: list[str] = []
    follow_up = ""
    if intent == "leave_permission":
        missing = [f for f in ("from_date", "to_date", "description") if not extracted.get(f)]
        if missing:
            follow_up = (
                f"To route your {extracted.get('request_kind', 'Leave')} request to the **{extracted['department_code']} HOD**, "
                f"please provide: **{', '.join(missing)}** (for example: `from 2026-12-15 to 2026-12-16 due to medical fever`)."
            )
    elif intent in {"fee_issue", "document_request", "salary_issue"}:
        if not extracted.get("description") or len(str(extracted.get("description", "")).strip()) < 8:
            missing = ["description"]
            follow_up = "Please describe the details of your request or grievance so I can route it to the Administration Department."

    return {
        "intent": intent,
        "extracted_fields": extracted,
        "needs_follow_up": bool(missing),
        "missing_fields": missing,
        "follow_up_question": follow_up,
        "execution_mode": mode,
        "duration_ms": int((time.perf_counter() - t0) * 1000),
    }


def _verify_portal_request(user: User, intent: str, fields: dict[str, Any]) -> tuple[bool, list[str]]:
    errors: list[str] = []
    allowed_by_role = {
        "student": {"leave_permission", "fee_issue", "document_request"},
        "faculty": {"leave_permission", "salary_issue"},
        "hod": {"salary_issue"},
        "admin": set(),
    }
    if intent not in allowed_by_role.get(user.role, set()):
        errors.append(f"Role '{user.role.upper()}' is not permitted to submit '{intent}' requests.")

    dept = str(fields.get("department_code", "")).upper()
    if dept not in VALID_DEPARTMENTS:
        errors.append("Department must be one of CSE, AIML, IS, or EC.")

    if intent == "leave_permission":
        try:
            f_dt = date.fromisoformat(str(fields.get("from_date")))
            t_dt = date.fromisoformat(str(fields.get("to_date")))
            if t_dt < f_dt:
                errors.append("To Date cannot be earlier than From Date.")
        except Exception:
            errors.append("Valid From Date and To Date (YYYY-MM-DD) are required.")

    if len(str(fields.get("description", "")).strip()) < 5:
        errors.append("Please provide at least 5 characters of details.")

    return len(errors) == 0, errors


def run_portal_orchestration(
    db: Session,
    *,
    current_user: User,
    message: str,
    conversation_history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    trace_id = f"tr-{uuid.uuid4().hex[:12]}"

    def node_understand(state: PortalOrchestratorState) -> PortalOrchestratorState:
        res = _understand_portal_request(state["message"], current_user, state.get("conversation_history") or [])
        step = {
            "agent_name": "Request Understanding Agent",
            "action": "classify_and_extract",
            "status": "needs_input" if res["needs_follow_up"] else "success",
            "summary": f"Intent={res['intent']}, dept={res['extracted_fields'].get('department_code')}",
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

    def route_after_understand(state: PortalOrchestratorState) -> str:
        if state.get("needs_follow_up"):
            return "follow_up"
        if state.get("intent") == "data_query":
            return "data_query"
        if state.get("intent") == "knowledge_query":
            return "knowledge_rag"
        return "verify_request"

    def node_follow_up(state: PortalOrchestratorState) -> PortalOrchestratorState:
        return {**state, "reply": state["follow_up_question"], "request_created": False}

    def node_data_query(state: PortalOrchestratorState) -> PortalOrchestratorState:
        res = answer_data_query(db, current_user, state["message"])
        step = {
            "agent_name": "Institutional Data Agent",
            "action": "query_role_scoped_data",
            "status": "success",
            "summary": f"Queried live institutional records for {res['scope']}.",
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
            "reply": res["answer"],
            "sources": [],
            "request_created": False,
            "execution_mode": res["execution_mode"],
            "agent_trace": [*state.get("agent_trace", []), step],
        }

    def node_knowledge_rag(state: PortalOrchestratorState) -> PortalOrchestratorState:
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

    def node_verify(state: PortalOrchestratorState) -> PortalOrchestratorState:
        t0 = time.perf_counter()
        valid, errors = _verify_portal_request(current_user, state["intent"], state["extracted_fields"])
        dur = int((time.perf_counter() - t0) * 1000)
        summary = "All role, department, and field checks passed." if valid else f"Validation errors: {errors}"
        step = {
            "agent_name": "Verification Agent",
            "action": "verify_role_and_fields",
            "status": "success" if valid else "warning",
            "summary": summary,
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            agent_name=step["agent_name"],
            action=step["action"],
            user_id=current_user.id,
            output_summary=summary,
            status=step["status"],
            execution_mode="deterministic_fallback",
            duration_ms=dur,
        )
        return {
            **state,
            "verification_valid": valid,
            "verification_errors": errors,
            "agent_trace": [*state.get("agent_trace", []), step],
        }

    def route_after_verify(state: PortalOrchestratorState) -> str:
        return "route_and_persist" if state.get("verification_valid") else "verification_failed"

    def node_verification_failed(state: PortalOrchestratorState) -> PortalOrchestratorState:
        errs = "\n".join(f"- {e}" for e in state.get("verification_errors", []))
        return {
            **state,
            "request_created": False,
            "reply": f"Unable to submit request:\n\n{errs}",
        }

    def node_route_and_persist(state: PortalOrchestratorState) -> PortalOrchestratorState:
        t0 = time.perf_counter()
        fields = state["extracted_fields"]
        intent = state["intent"]
        dept = str(fields["department_code"]).upper()

        authority, target_dept, assignee = resolve_routing_target(
            db,
            requester_role=current_user.role,
            category=intent,
            department_code=dept,
        )

        sub_type = fields.get("sub_type") or intent.replace("_", " ").title()
        req_kind = fields.get("request_kind")
        f_dt = date.fromisoformat(str(fields["from_date"])) if fields.get("from_date") else None
        t_dt = date.fromisoformat(str(fields["to_date"])) if fields.get("to_date") else None
        title = f"{req_kind or sub_type} Request ({dept})" if intent == "leave_permission" else f"{sub_type} ({dept})"
        ai_summary = f"AI Agent Triage: {current_user.role.upper()} {sub_type} ({dept}) automatically routed to {authority} ({target_dept})."

        req = GrievanceRequest(
            request_code=generate_request_code(db),
            requester_user_id=current_user.id,
            requester_role=current_user.role,
            requester_name=current_user.full_name,
            requester_identifier=current_user.usn or current_user.faculty_id or current_user.username,
            department_code=dept,
            semester_or_designation=f"Semester {current_user.semester}" if current_user.semester else current_user.designation,
            category=intent,
            sub_type=sub_type,
            request_kind=req_kind,
            from_date=f_dt,
            to_date=t_dt,
            title=title,
            description=str(fields["description"]).strip(),
            assigned_authority=authority,
            assigned_department=target_dept,
            assigned_to_user_id=assignee.id if assignee else None,
            status="Pending",
            ai_summary=ai_summary,
        )
        db.add(req)
        db.flush()

        add_request_history(db, request_obj=req, actor=current_user, status="Submitted", remarks="Submitted via AI Assistant.")
        add_request_history(
            db,
            request_obj=req,
            actor=current_user,
            status="Pending",
            remarks=f"Automatically routed to {authority} ({target_dept}).",
        )

        dur_wf = int((time.perf_counter() - t0) * 1000)
        wf_step = {
            "agent_name": "Workflow Routing Agent",
            "action": "persist_and_route_request",
            "status": "success",
            "summary": f"Created {req.request_code} -> {authority} ({target_dept})",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur_wf,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            request_id=req.id,
            agent_name=wf_step["agent_name"],
            action=wf_step["action"],
            user_id=current_user.id,
            output_summary=wf_step["summary"],
            status="success",
            duration_ms=dur_wf,
        )

        # Notification Agent
        t_n = time.perf_counter()
        create_notification(
            db,
            user_id=current_user.id,
            title=f"Request Submitted: {req.request_code}",
            message=f"Your request '{req.title}' was submitted via AI Assistant and routed to {authority} ({target_dept}).",
            notification_type="request_submitted",
            related_request_id=req.id,
        )
        if assignee:
            create_notification(
                db,
                user_id=assignee.id,
                title=f"New Assigned Request: {req.request_code}",
                message=f"{current_user.full_name} ({current_user.role.upper()}, {dept}) submitted '{req.title}'.",
                notification_type="request_assigned",
                related_request_id=req.id,
            )
        dur_n = int((time.perf_counter() - t_n) * 1000)
        notif_step = {
            "agent_name": "Notification Agent",
            "action": "dispatch_notifications",
            "status": "success",
            "summary": f"Notified requester and {assignee.full_name if assignee else authority}.",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur_n,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            request_id=req.id,
            agent_name=notif_step["agent_name"],
            action=notif_step["action"],
            user_id=current_user.id,
            output_summary=notif_step["summary"],
            status="success",
            duration_ms=dur_n,
        )

        # Audit Agent
        t_a = time.perf_counter()
        record_audit_event(
            db,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            action="ai_assistant_request_submitted",
            entity_type="grievance_request",
            entity_id=req.request_code,
            details={"trace_id": trace_id, "assigned_authority": authority, "assigned_department": target_dept},
        )
        dur_a = int((time.perf_counter() - t_a) * 1000)
        audit_step = {
            "agent_name": "Audit Agent",
            "action": "record_audit_trail",
            "status": "success",
            "summary": f"Recorded audit event for {req.request_code}.",
            "execution_mode": "deterministic_fallback",
            "duration_ms": dur_a,
        }
        record_agent_activity(
            db,
            trace_id=trace_id,
            request_id=req.id,
            agent_name=audit_step["agent_name"],
            action=audit_step["action"],
            user_id=current_user.id,
            output_summary=audit_step["summary"],
            status="success",
            duration_ms=dur_a,
        )

        reply = (
            f"Your request has been verified, saved, and routed automatically:\n\n"
            f"- **Request ID:** `{req.request_code}`\n"
            f"- **Category:** {sub_type}\n"
            f"- **Department:** {dept}\n"
            f"- **Routed To:** {authority} ({target_dept})\n"
            f"- **Current Status:** `{req.status}`"
        )

        return {
            **state,
            "request_created": True,
            "request_id": req.id,
            "request_code": req.request_code,
            "assigned_authority": authority,
            "assigned_department": target_dept,
            "workflow_status": req.status,
            "reply": reply,
            "agent_trace": [*state.get("agent_trace", []), wf_step, notif_step, audit_step],
        }

    graph = StateGraph(PortalOrchestratorState)
    graph.add_node("understand_request", node_understand)
    graph.add_node("follow_up", node_follow_up)
    graph.add_node("data_query", node_data_query)
    graph.add_node("knowledge_rag", node_knowledge_rag)
    graph.add_node("verify_request", node_verify)
    graph.add_node("verification_failed", node_verification_failed)
    graph.add_node("route_and_persist", node_route_and_persist)

    graph.set_entry_point("understand_request")
    graph.add_conditional_edges(
        "understand_request",
        route_after_understand,
        {
            "follow_up": "follow_up",
            "data_query": "data_query",
            "knowledge_rag": "knowledge_rag",
            "verify_request": "verify_request",
        },
    )
    graph.add_conditional_edges(
        "verify_request",
        route_after_verify,
        {
            "route_and_persist": "route_and_persist",
            "verification_failed": "verification_failed",
        },
    )
    graph.add_edge("follow_up", END)
    graph.add_edge("data_query", END)
    graph.add_edge("knowledge_rag", END)
    graph.add_edge("verification_failed", END)
    graph.add_edge("route_and_persist", END)

    compiled = graph.compile()
    final = compiled.invoke(
        {
            "trace_id": trace_id,
            "message": message,
            "conversation_history": conversation_history or [],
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
        "intent": final.get("intent", "knowledge_query"),
        "reply": final.get("reply", ""),
        "needs_follow_up": final.get("needs_follow_up", False),
        "missing_fields": final.get("missing_fields", []),
        "request_created": final.get("request_created", False),
        "request_id": final.get("request_id"),
        "request_code": final.get("request_code"),
        "assigned_authority": final.get("assigned_authority"),
        "assigned_department": final.get("assigned_department"),
        "workflow_status": final.get("workflow_status"),
        "sources": final.get("sources", []),
        "agent_trace": final.get("agent_trace", []),
        "execution_mode": final.get("execution_mode", "deterministic_fallback"),
    }
