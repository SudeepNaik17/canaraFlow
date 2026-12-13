import hashlib
import hmac
import io
import time
import uuid
from datetime import datetime, timezone
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session

from app.agents.audit_agent import record_agent_activity
from app.config import get_settings
from app.database.session import get_db
from app.models.models import StudentFeeInstallment, StudentFeePayment, User
from app.security.auth import get_current_user, require_roles
from app.services.routing import create_notification, record_audit_event

router = APIRouter(prefix="/api/payments", tags=["Student Fee Payments"])


class CreateOrderRequest(BaseModel):
    fee_id: int
    pay_amount_inr: Optional[float] = None


class VerifyPaymentRequest(BaseModel):
    fee_id: int
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    paid_amount_inr: Optional[float] = None


class AdminSetFeeRequest(BaseModel):
    student_user_id: int
    fee_type: str  # 'college_fee' | 'hostel_fee'
    amount_inr: float
    fee_title: Optional[str] = None
    academic_year: Optional[str] = None


class AdminUpdateFeeRequest(BaseModel):
    amount_inr: float
    fee_title: Optional[str] = None
    academic_year: Optional[str] = None


def _remaining_amount(fee: StudentFeePayment) -> float:
    paid = float(fee.paid_amount_inr or 0.0)
    return max(0.0, round(float(fee.amount_inr) - paid, 2))


def _serialize_fee(fee: StudentFeePayment, student: User, mentor_name: Optional[str] = None) -> dict:
    paid_amt = float(fee.paid_amount_inr or 0.0)
    remaining = _remaining_amount(fee)
    return {
        "id": fee.id,
        "student_user_id": student.id,
        "student_name": student.full_name,
        "student_usn": student.usn or student.username,
        "student_email": student.email,
        "department_code": student.department_code,
        "semester": student.semester,
        "mentor_name": mentor_name,
        "fee_type": fee.fee_type,
        "fee_title": fee.fee_title,
        "academic_year": fee.academic_year,
        "amount_inr": fee.amount_inr,
        "paid_amount_inr": paid_amt,
        "remaining_amount_inr": remaining,
        "status": fee.status,
        "razorpay_order_id": fee.razorpay_order_id,
        "razorpay_payment_id": fee.razorpay_payment_id,
        "utr_number": fee.utr_number,
        "payment_method": fee.payment_method,
        "receipt_number": fee.receipt_number,
        "paid_at": fee.paid_at.isoformat() if fee.paid_at else None,
    }


def _fetch_razorpay_payment_info(
    payment_id: str,
    key_id: str,
    key_secret: str,
    fallback_amount_inr: Optional[float],
) -> tuple[str, str, Optional[float]]:
    """Fetch full Razorpay payment details to extract bank UTR/RRN, payment method, and exact paid INR."""
    fallback_utr = f"UTR-{payment_id[-10:].upper()}"
    method = "razorpay"
    paid_inr = fallback_amount_inr
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.get(
                f"https://api.razorpay.com/v1/payments/{payment_id}",
                auth=(key_id, key_secret),
            )
            if resp.status_code == 200:
                pdata = resp.json()
                method = str(pdata.get("method") or "razorpay")
                if isinstance(pdata.get("amount"), (int, float)) and pdata["amount"] > 0:
                    paid_inr = round(float(pdata["amount"]) / 100.0, 2)
                acq = pdata.get("acquirer_data") or {}
                utr = (
                    acq.get("utr")
                    or acq.get("rrn")
                    or acq.get("bank_transaction_id")
                    or acq.get("auth_code")
                    or pdata.get("vpa")
                )
                if utr:
                    return str(utr), method, paid_inr
    except Exception:
        pass
    return fallback_utr, method, paid_inr


def _build_receipt_pdf(
    fee: StudentFeePayment,
    student: User,
    installments: list[StudentFeeInstallment],
) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4

    # Fallback if no installment rows exist yet for a legacy Paid row
    entries = installments or [
        StudentFeeInstallment(
            fee_payment_id=fee.id,
            student_user_id=student.id,
            installment_no=1,
            amount_inr=float(fee.paid_amount_inr or fee.amount_inr),
            razorpay_order_id=fee.razorpay_order_id,
            razorpay_payment_id=fee.razorpay_payment_id,
            utr_number=fee.utr_number,
            payment_method=fee.payment_method,
            receipt_number=fee.receipt_number or f"RCP-2026-{fee.id:04d}-1",
            paid_at=fee.paid_at or datetime.now(timezone.utc),
        )
    ]

    total_pages = len(entries)
    cumulative_paid = 0.0

    for page_idx, inst in enumerate(entries, start=1):
        inst_amt = float(inst.amount_inr or 0.0)
        cumulative_paid = min(float(fee.amount_inr), round(cumulative_paid + inst_amt, 2))
        rem_after = max(0.0, round(float(fee.amount_inr) - cumulative_paid, 2))
        status_label = "PAID & VERIFIED" if rem_after <= 0.01 else f"INSTALLMENT #{inst.installment_no} VERIFIED"

        c.setFillColor(colors.HexColor("#2B2520"))
        c.rect(0, height - 38 * mm, width, 38 * mm, fill=1, stroke=0)

        c.setFillColor(colors.HexColor("#FCF9F5"))
        c.setFont("Helvetica-Bold", 18)
        c.drawString(20 * mm, height - 18 * mm, "CANARA ENGINEERING COLLEGE")
        c.setFont("Helvetica", 10)
        c.drawString(20 * mm, height - 25 * mm, "Benjanapadavu, Mangaluru · Official Institutional Fee Receipt")
        c.setFont("Helvetica-Bold", 11)
        c.drawRightString(width - 20 * mm, height - 18 * mm, f"RECEIPT #{inst.receipt_number}")
        c.setFont("Helvetica", 9)
        c.drawRightString(width - 20 * mm, height - 25 * mm, f"{status_label} · Page {page_idx} of {total_pages}")

        y = height - 54 * mm
        c.setFillColor(colors.HexColor("#2B2520"))
        c.setFont("Helvetica-Bold", 12)
        c.drawString(20 * mm, y, f"Installment #{inst.installment_no} — Transaction & Student Particulars")
        y -= 4 * mm
        c.setStrokeColor(colors.HexColor("#D6CEC4"))
        c.line(20 * mm, y, width - 20 * mm, y)
        y -= 9 * mm

        paid_str = inst.paid_at.strftime("%d %b %Y, %I:%M %p UTC") if inst.paid_at else "Verified"
        utr_val = inst.utr_number or (
            f"UTR-{inst.razorpay_payment_id[-10:].upper()}" if inst.razorpay_payment_id else "N/A"
        )

        rows = [
            ("Student Name", student.full_name),
            ("USN / Institutional ID", student.usn or student.username),
            ("Email", student.email),
            ("Department & Semester", f"{student.department_code} · Semester {student.semester or '-'}"),
            ("Fee Category", "Hostel Fee" if fee.fee_type == "hostel_fee" else "College Fee"),
            ("Fee Description", fee.fee_title),
            ("Academic Year", fee.academic_year),
            ("Total Fee Amount", f"INR {fee.amount_inr:,.2f}"),
            ("This Installment Paid", f"INR {inst_amt:,.2f}"),
            ("Cumulative Paid (Up to #{0})".format(inst.installment_no), f"INR {cumulative_paid:,.2f}"),
            ("Remaining Balance", f"INR {rem_after:,.2f}"),
            ("Payment Method", (inst.payment_method or "Razorpay").upper()),
            ("UTR / Bank Reference No.", utr_val),
            ("Razorpay Payment ID", inst.razorpay_payment_id or "N/A"),
            ("Razorpay Order ID", inst.razorpay_order_id or "N/A"),
            ("Transaction Timestamp", paid_str),
        ]

        for label, val in rows:
            c.setFont("Helvetica-Bold", 10)
            c.setFillColor(colors.HexColor("#6E655C"))
            c.drawString(22 * mm, y, label)
            c.setFont("Helvetica", 10.5)
            c.setFillColor(colors.HexColor("#2B2520"))
            c.drawString(82 * mm, y, str(val))
            y -= 7.8 * mm
            c.setStrokeColor(colors.HexColor("#EFECE8"))
            c.line(20 * mm, y + 3 * mm, width - 20 * mm, y + 3 * mm)

        y -= 6 * mm
        c.setFillColor(colors.HexColor("#F5EFE6"))
        c.roundRect(20 * mm, y - 18 * mm, width - 40 * mm, 22 * mm, 4 * mm, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#2B2520"))
        c.setFont("Helvetica-Bold", 9.5)
        c.drawString(25 * mm, y - 4 * mm, "Automated Receipt Verification")
        c.setFont("Helvetica", 8.5)
        c.setFillColor(colors.HexColor("#4A423B"))
        c.drawString(
            25 * mm,
            y - 11 * mm,
            "Generated automatically by the CampusFlow Receipt Generation Agent after Razorpay signature verification.",
        )

        c.showPage()

    c.save()
    return buf.getvalue()


@router.get("/my")
def get_my_payments(
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    rows = (
        db.query(StudentFeePayment)
        .filter(StudentFeePayment.student_user_id == current_user.id)
        .order_by(StudentFeePayment.fee_type.asc(), StudentFeePayment.id.asc())
        .all()
    )
    is_hosteller = any(r.fee_type == "hostel_fee" for r in rows)
    return {
        "is_hosteller": is_hosteller,
        "razorpay_configured": settings.razorpay_configured,
        "razorpay_key_id": settings.RAZORPAY_KEY_ID.strip() if settings.razorpay_configured else None,
        "fees": [_serialize_fee(r, current_user) for r in rows],
    }


@router.post("/create-order")
def create_razorpay_order(
    payload: CreateOrderRequest,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    if not settings.razorpay_configured:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.",
        )

    fee = (
        db.query(StudentFeePayment)
        .filter(
            StudentFeePayment.id == payload.fee_id,
            StudentFeePayment.student_user_id == current_user.id,
        )
        .first()
    )
    if not fee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fee record not found.")

    remaining = _remaining_amount(fee)
    if remaining <= 0.0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This fee is already fully paid.")

    charge_amount = remaining if payload.pay_amount_inr is None else round(float(payload.pay_amount_inr), 2)
    if charge_amount < 1.0 or charge_amount > remaining:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Enter an amount between INR 1 and INR {remaining:,.2f}.",
        )

    amount_paise = int(round(charge_amount * 100))
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.RAZORPAY_KEY_ID.strip(), settings.RAZORPAY_KEY_SECRET.strip()),
                json={
                    "amount": amount_paise,
                    "currency": "INR",
                    "receipt": f"fee_{fee.id}_{current_user.id}",
                    "notes": {
                        "student_usn": current_user.usn or current_user.username,
                        "department": current_user.department_code,
                        "fee_type": fee.fee_type,
                        "pay_amount_inr": str(charge_amount),
                    },
                },
            )
            if resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Razorpay order creation failed ({resp.status_code}): {resp.text}",
                )
            order_data = resp.json()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not reach Razorpay API: {exc}",
        ) from exc

    fee.razorpay_order_id = order_data["id"]
    db.commit()

    return {
        "order_id": order_data["id"],
        "amount": order_data["amount"],
        "pay_amount_inr": charge_amount,
        "currency": order_data.get("currency", "INR"),
        "key_id": settings.RAZORPAY_KEY_ID.strip(),
        "fee_id": fee.id,
        "fee_title": fee.fee_title,
        "student_name": current_user.full_name,
        "student_email": current_user.email,
    }


@router.post("/verify")
def verify_razorpay_payment(
    payload: VerifyPaymentRequest,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    t0 = time.perf_counter()
    settings = get_settings()
    if not settings.razorpay_configured:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Razorpay is not configured.",
        )

    fee = (
        db.query(StudentFeePayment)
        .filter(
            StudentFeePayment.id == payload.fee_id,
            StudentFeePayment.student_user_id == current_user.id,
        )
        .first()
    )
    if not fee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fee record not found.")

    expected_sig = hmac.new(
        settings.RAZORPAY_KEY_SECRET.strip().encode("utf-8"),
        f"{payload.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, payload.razorpay_signature):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid Razorpay payment signature.")

    remaining_before = _remaining_amount(fee)
    utr_number, payment_method, rzp_paid_inr = _fetch_razorpay_payment_info(
        payload.razorpay_payment_id,
        settings.RAZORPAY_KEY_ID.strip(),
        settings.RAZORPAY_KEY_SECRET.strip(),
        payload.paid_amount_inr if payload.paid_amount_inr is not None else remaining_before,
    )

    installment_inr = min(remaining_before, float(rzp_paid_inr or remaining_before))
    fee.paid_amount_inr = min(float(fee.amount_inr), round(float(fee.paid_amount_inr or 0.0) + installment_inr, 2))
    remaining_after = _remaining_amount(fee)

    now_ts = datetime.now(timezone.utc)
    next_inst_no = db.query(StudentFeeInstallment).filter_by(fee_payment_id=fee.id).count() + 1
    inst_receipt = f"RCP-2026-{fee.id:04d}-{next_inst_no}"

    fee.status = "Paid" if remaining_after <= 0.01 else "Pending"
    fee.razorpay_order_id = payload.razorpay_order_id
    fee.razorpay_payment_id = payload.razorpay_payment_id
    fee.utr_number = utr_number
    fee.payment_method = payment_method
    fee.receipt_number = f"RCP-2026-{fee.id:04d}"
    fee.paid_at = now_ts

    db.add(
        StudentFeeInstallment(
            fee_payment_id=fee.id,
            student_user_id=current_user.id,
            installment_no=next_inst_no,
            amount_inr=installment_inr,
            razorpay_order_id=payload.razorpay_order_id,
            razorpay_payment_id=payload.razorpay_payment_id,
            utr_number=utr_number,
            payment_method=payment_method,
            receipt_number=inst_receipt,
            paid_at=now_ts,
        )
    )

    duration_ms = int((time.perf_counter() - t0) * 1000)
    record_agent_activity(
        db,
        trace_id=f"rcp-{uuid.uuid4().hex[:10]}",
        agent_name="Receipt Generation Agent",
        action="generate_fee_receipt",
        user_id=current_user.id,
        input_summary=f"fee_id={fee.id}, installment=INR {installment_inr}",
        output_summary=f"Generated {fee.receipt_number} (UTR {utr_number}). Remaining: INR {remaining_after}.",
        status="success",
        execution_mode="razorpay_verified",
        duration_ms=duration_ms,
    )

    create_notification(
        db,
        user_id=current_user.id,
        title=f"Payment Confirmed: {fee.fee_title}",
        message=f"INR {installment_inr:,.2f} paid (UTR: {utr_number}). Remaining balance: INR {remaining_after:,.2f}.",
        notification_type="fee_payment",
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="fee_payment_verified",
        entity_type="student_fee_payment",
        entity_id=str(fee.id),
        details={
            "fee_type": fee.fee_type,
            "installment_inr": installment_inr,
            "total_paid_inr": fee.paid_amount_inr,
            "remaining_inr": remaining_after,
            "razorpay_payment_id": payload.razorpay_payment_id,
            "utr_number": utr_number,
        },
    )
    db.commit()
    db.refresh(fee)

    return _serialize_fee(fee, current_user)


@router.get("/{fee_id}/receipt")
def download_fee_receipt(
    fee_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fee = db.query(StudentFeePayment).filter(StudentFeePayment.id == fee_id).first()
    if not fee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fee record not found.")

    student = db.query(User).filter(User.id == fee.student_user_id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")

    allowed = (
        (current_user.role == "student" and student.id == current_user.id)
        or (current_user.role == "faculty" and student.mentor_id == current_user.id)
        or (current_user.role == "hod" and student.department_code == current_user.department_code)
        or (current_user.role == "admin")
    )
    if not allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to download this receipt.")
    if float(fee.paid_amount_inr or 0.0) <= 0 and fee.status != "Paid":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Receipt is available after at least one payment.")

    installments = (
        db.query(StudentFeeInstallment)
        .filter(StudentFeeInstallment.fee_payment_id == fee.id)
        .order_by(StudentFeeInstallment.installment_no.asc())
        .all()
    )
    pdf_bytes = _build_receipt_pdf(fee, student, installments)
    filename = f"Receipt_{fee.receipt_number or fee.id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def _query_staff_payments(
    db: Session,
    *,
    mentor_user_id: Optional[int] = None,
    department_code: Optional[str] = None,
    status_filter: Optional[str] = None,
) -> list[dict]:
    query = (
        db.query(StudentFeePayment, User)
        .join(User, StudentFeePayment.student_user_id == User.id)
        .filter(User.role == "student", User.is_active.is_(True))
    )
    if mentor_user_id is not None:
        query = query.filter(User.mentor_id == mentor_user_id)
    if department_code:
        query = query.filter(User.department_code == department_code.upper())
    if status_filter in ("Paid", "Pending"):
        query = query.filter(StudentFeePayment.status == status_filter)

    rows = query.order_by(StudentFeePayment.status.asc(), User.department_code.asc(), User.usn.asc()).all()
    mentor_ids = {stu.mentor_id for _, stu in rows if stu.mentor_id}
    mentor_map = (
        {m.id: m.full_name for m in db.query(User).filter(User.id.in_(mentor_ids)).all()}
        if mentor_ids
        else {}
    )
    return [_serialize_fee(fee, stu, mentor_map.get(stu.mentor_id)) for fee, stu in rows]


@router.get("/mentor")
def get_mentor_mentee_payments(
    status_filter: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles(["faculty"])),
    db: Session = Depends(get_db),
):
    return _query_staff_payments(db, mentor_user_id=current_user.id, status_filter=status_filter)


@router.get("/hod")
def get_hod_department_payments(
    status_filter: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles(["hod"])),
    db: Session = Depends(get_db),
):
    return _query_staff_payments(db, department_code=current_user.department_code, status_filter=status_filter)


@router.get("/admin")
def get_admin_all_payments(
    department_code: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    return _query_staff_payments(db, department_code=department_code, status_filter=status_filter)


@router.get("/admin/students")
def list_students_for_fee_setup(
    department_code: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    query = db.query(User).filter(User.role == "student", User.is_active.is_(True))
    if department_code:
        query = query.filter(User.department_code == department_code.upper())
    students = query.order_by(User.department_code.asc(), User.usn.asc(), User.full_name.asc()).all()
    return [
        {
            "id": s.id,
            "full_name": s.full_name,
            "usn": s.usn or s.username,
            "department_code": s.department_code,
            "semester": s.semester,
        }
        for s in students
    ]


@router.post("/admin/set-fee")
def admin_set_student_fee(
    payload: AdminSetFeeRequest,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    if payload.fee_type not in ("college_fee", "hostel_fee"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="fee_type must be 'college_fee' or 'hostel_fee'.",
        )
    amount = round(float(payload.amount_inr), 2)
    if amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fee amount must be greater than 0.",
        )

    student = (
        db.query(User)
        .filter(User.id == payload.student_user_id, User.role == "student", User.is_active.is_(True))
        .first()
    )
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")

    default_title = "Hostel & Mess Fee" if payload.fee_type == "hostel_fee" else "College Tuition Fee"
    academic_year = (payload.academic_year or "2026-27").strip() or "2026-27"
    fee_title = (payload.fee_title or default_title).strip() or default_title

    fee = (
        db.query(StudentFeePayment)
        .filter(
            StudentFeePayment.student_user_id == student.id,
            StudentFeePayment.fee_type == payload.fee_type,
        )
        .order_by(StudentFeePayment.id.desc())
        .first()
    )

    action_label = "fee_updated"
    if fee:
        old_amount = float(fee.amount_inr)
        fee.amount_inr = amount
        if payload.fee_title and payload.fee_title.strip():
            fee.fee_title = fee_title
        if payload.academic_year and payload.academic_year.strip():
            fee.academic_year = academic_year
        paid_amt = float(fee.paid_amount_inr or 0.0)
        fee.status = "Paid" if paid_amt >= amount else "Pending"
        if fee.status == "Pending":
            fee.paid_at = None
        summary = f"Updated {fee.fee_title} for {student.full_name} ({student.usn or student.username}) from INR {old_amount:,.2f} to INR {amount:,.2f}."
    else:
        action_label = "fee_created"
        fee = StudentFeePayment(
            student_user_id=student.id,
            fee_type=payload.fee_type,
            fee_title=fee_title,
            academic_year=academic_year,
            amount_inr=amount,
            paid_amount_inr=0.0,
            status="Pending",
        )
        db.add(fee)
        db.flush()
        summary = f"Set {fee.fee_title} for {student.full_name} ({student.usn or student.username}) to INR {amount:,.2f}."

    create_notification(
        db,
        user_id=student.id,
        title="Fee Amount Updated" if action_label == "fee_updated" else "New Fee Assigned",
        message=f"Administration set your {fee.fee_title} ({fee.academic_year}) to INR {amount:,.2f}.",
        notification_type="fee_update",
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action=action_label,
        entity_type="student_fee_payment",
        entity_id=str(fee.id),
        details={"summary": summary, "student_id": student.id, "fee_type": fee.fee_type, "amount_inr": amount},
    )
    db.commit()
    db.refresh(fee)

    mentor_name = None
    if student.mentor_id:
        mentor = db.query(User).filter(User.id == student.mentor_id).first()
        mentor_name = mentor.full_name if mentor else None
    return _serialize_fee(fee, student, mentor_name)


@router.patch("/admin/{fee_id}")
def admin_update_student_fee(
    fee_id: int,
    payload: AdminUpdateFeeRequest,
    current_user: User = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    amount = round(float(payload.amount_inr), 2)
    if amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fee amount must be greater than 0.",
        )

    fee = db.query(StudentFeePayment).filter(StudentFeePayment.id == fee_id).first()
    if not fee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Fee record not found.")

    student = db.query(User).filter(User.id == fee.student_user_id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")

    old_amount = float(fee.amount_inr)
    fee.amount_inr = amount
    if payload.fee_title and payload.fee_title.strip():
        fee.fee_title = payload.fee_title.strip()
    if payload.academic_year and payload.academic_year.strip():
        fee.academic_year = payload.academic_year.strip()

    paid_amt = float(fee.paid_amount_inr or 0.0)
    fee.status = "Paid" if paid_amt >= amount else "Pending"
    if fee.status == "Pending":
        fee.paid_at = None

    create_notification(
        db,
        user_id=student.id,
        title="Fee Amount Updated",
        message=f"Administration updated your {fee.fee_title} ({fee.academic_year}) to INR {amount:,.2f}.",
        notification_type="fee_update",
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="fee_updated",
        entity_type="student_fee_payment",
        entity_id=str(fee.id),
        details={
            "summary": f"Updated {fee.fee_title} for {student.full_name} ({student.usn or student.username}) from INR {old_amount:,.2f} to INR {amount:,.2f}.",
            "student_id": student.id,
            "fee_type": fee.fee_type,
            "old_amount_inr": old_amount,
            "new_amount_inr": amount,
        },
    )
    db.commit()
    db.refresh(fee)

    mentor_name = None
    if student.mentor_id:
        mentor = db.query(User).filter(User.id == student.mentor_id).first()
        mentor_name = mentor.full_name if mentor else None
    return _serialize_fee(fee, student, mentor_name)
