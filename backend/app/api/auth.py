from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import User
from app.schemas.schemas import ChangePasswordRequest, ForgotPasswordRequest, LoginRequest, TokenResponse, UserProfileOut
from app.security.auth import create_access_token, get_current_user, hash_password, verify_password
from app.services.routing import record_audit_event

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = (
        db.query(User)
        .filter(or_(User.email == ident.lower(), User.username == ident))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        record_audit_event(
            db,
            actor_user_id=user.id if user else None,
            actor_role=user.role if user else "anonymous",
            action="login_failed",
            entity_type="user",
            entity_id=ident,
            details={"portal_role": payload.portal_role},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password.",
        )

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled.")

    if payload.portal_role and user.role != payload.portal_role:
        record_audit_event(
            db,
            actor_user_id=user.id,
            actor_role=user.role,
            action="wrong_login_portal_blocked",
            entity_type="user",
            entity_id=user.email,
            details={"attempted_portal": payload.portal_role, "actual_role": user.role},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This account has role '{user.role.upper()}'. Please sign in using the {user.role.upper()} Login Portal.",
        )

    token = create_access_token(user_id=user.id, role=user.role, email=user.email)
    record_audit_event(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        action="login_success",
        entity_type="user",
        entity_id=str(user.id),
        details={"portal_role": payload.portal_role or user.role},
    )
    db.commit()
    return TokenResponse(access_token=token, user=UserProfileOut.model_validate(user))


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    query = db.query(User).filter(or_(User.email == ident.lower(), User.username == ident))
    if payload.portal_role:
        query = query.filter(User.role == payload.portal_role)
    user = query.first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No matching account found for this portal.",
        )

    if payload.new_password:
        user.password_hash = hash_password(payload.new_password)
        record_audit_event(
            db,
            actor_user_id=user.id,
            actor_role=user.role,
            action="password_reset_completed",
            entity_type="user",
            entity_id=user.email,
        )
        db.commit()
        return {"status": "reset", "message": "Password has been updated. You may now sign in."}

    record_audit_event(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        action="password_reset_requested",
        entity_type="user",
        entity_id=user.email,
    )
    db.commit()
    return {"status": "verified", "message": f"Account verified for {user.email}. Enter a new password to complete reset."}


@router.get("/me", response_model=UserProfileOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserProfileOut.model_validate(current_user)


@router.post("/change-password", response_model=UserProfileOut)
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current temporary password is incorrect.",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your temporary password.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    current_user.must_change_password = False
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="password_changed",
        entity_type="user",
        entity_id=current_user.email,
    )
    db.commit()
    db.refresh(current_user)
    return UserProfileOut.model_validate(current_user)
