from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import (
    client_ip_from_request,
    create_access_token,
    get_current_admin,
    rate_limiter,
    require_roles,
    verify_password,
)
from app.core.config import get_settings
from app.core.database import get_db
from app.core.enums import UserRole
from app.models import AdminUser, AuditLog, ContentVersion, Feedback
from app.schemas.admin import (
    AdminContentCreate,
    AdminContentItemOut,
    AdminContentUpdate,
    AdminFeedbackItemOut,
    AdminFeedbackUpdate,
    AdminLoginRequest,
    AdminLoginResponse,
    AdminOverviewOut,
    AdminSourceOut,
    AdminTransitionRequest,
    AdminUserCreate,
    AdminUserOut,
    AuditLogOut,
    ContentVersionOut,
)
from app.services.admin_service import (
    create_admin_user,
    create_content_draft,
    get_admin_overview,
    list_audit_logs,
    list_content_admin,
    list_due_for_review,
    list_sources_admin,
    restore_version,
    transition_content_status,
    update_content_item,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post("/auth/login", response_model=AdminLoginResponse)
def admin_login(
    payload: AdminLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AdminLoginResponse:
    """Secure RBAC login with rate limiting and Argon2id verification (FR-64, SEC-2, SEC-5)."""
    settings = get_settings()
    ip = client_ip_from_request(request)
    rate_limiter.check(
        f"admin_login:{ip}",
        max_requests=settings.admin_login_rate_limit_per_min,
        window_seconds=60,
    )

    email_norm = payload.email.strip().lower()
    user = db.execute(select(AdminUser).where(AdminUser.email == email_norm)).scalar_one_or_none()
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        # Generic error avoids user enumeration
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token, expires_in = create_access_token(user)
    db.add(
        AuditLog(
            user_id=user.id,
            action="admin_login",
            entity_type="admin_user",
            entity_id=user.id,
            diff_json={"role": user.role},
        )
    )
    db.commit()
    return AdminLoginResponse(
        access_token=token,
        expires_in=expires_in,
        user=AdminUserOut.model_validate(user),
    )


@router.get("/auth/me", response_model=AdminUserOut)
def admin_me(user: AdminUser = Depends(get_current_admin)) -> AdminUserOut:
    return AdminUserOut.model_validate(user)


@router.get("/overview", response_model=AdminOverviewOut)
def admin_overview(
    user: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewOut:
    return get_admin_overview(db, user)


@router.get("/sources", response_model=list[AdminSourceOut])
def admin_sources(
    _user: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminSourceOut]:
    return list_sources_admin(db)


@router.get("/content", response_model=list[AdminContentItemOut])
def admin_list_content(
    entity_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    _user: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminContentItemOut]:
    return list_content_admin(db, entity_type=entity_type, status_filter=status_filter)


@router.post("/content", response_model=AdminContentItemOut, status_code=status.HTTP_201_CREATED)
def admin_create_content(
    payload: AdminContentCreate,
    user: AdminUser = Depends(require_roles(UserRole.EDITOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminContentItemOut:
    return create_content_draft(db, user=user, payload=payload)


@router.put("/content/{entity_type}/{entity_id}", response_model=AdminContentItemOut)
def admin_update_content(
    entity_type: str,
    entity_id: str,
    payload: AdminContentUpdate,
    user: AdminUser = Depends(require_roles(UserRole.EDITOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminContentItemOut:
    return update_content_item(
        db, user=user, entity_type=entity_type, entity_id=entity_id, payload=payload
    )


@router.post("/content/{entity_type}/{entity_id}/transition", response_model=AdminContentItemOut)
def admin_transition_content(
    entity_type: str,
    entity_id: str,
    payload: AdminTransitionRequest,
    user: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminContentItemOut:
    return transition_content_status(
        db, user=user, entity_type=entity_type, entity_id=entity_id, payload=payload
    )


@router.get("/due-for-review", response_model=list[AdminContentItemOut])
def admin_due_for_review(
    within_days: int = Query(default=30, ge=0, le=365),
    _user: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminContentItemOut]:
    return list_due_for_review(db, within_days=within_days)


@router.get("/feedback", response_model=list[AdminFeedbackItemOut])
def admin_list_feedback(
    _user: AdminUser = Depends(require_roles(UserRole.REVIEWER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[AdminFeedbackItemOut]:
    rows = db.execute(select(Feedback).order_by(Feedback.created_at.desc()).limit(100)).scalars()
    return [AdminFeedbackItemOut.model_validate(r) for r in rows]


@router.patch("/feedback/{feedback_id}", response_model=AdminFeedbackItemOut)
def admin_update_feedback(
    feedback_id: str,
    payload: AdminFeedbackUpdate,
    user: AdminUser = Depends(require_roles(UserRole.REVIEWER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminFeedbackItemOut:
    from uuid import UUID

    try:
        UUID(str(feedback_id))
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Feedback item not found.")
    fb = db.get(Feedback, feedback_id)
    if fb is None:
        raise HTTPException(status_code=404, detail="Feedback item not found.")
    old_status = fb.status
    fb.status = payload.status
    db.add(
        AuditLog(
            user_id=user.id,
            action="update_feedback_status",
            entity_type="feedback",
            entity_id=fb.id,
            diff_json={"from": old_status, "to": payload.status},
        )
    )
    db.commit()
    db.refresh(fb)
    return AdminFeedbackItemOut.model_validate(fb)


@router.get("/audit-logs", response_model=list[AuditLogOut])
def admin_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    _user: AdminUser = Depends(require_roles(UserRole.REVIEWER, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[AuditLogOut]:
    return list_audit_logs(db, limit=limit)


@router.get("/versions/{entity_type}/{entity_id}", response_model=list[ContentVersionOut])
def admin_list_versions(
    entity_type: str,
    entity_id: str,
    _user: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[ContentVersionOut]:
    rows = db.execute(
        select(ContentVersion)
        .where(
            ContentVersion.entity_type == entity_type,
            ContentVersion.entity_id == entity_id,
        )
        .order_by(ContentVersion.version.desc())
    ).scalars()
    return [ContentVersionOut.model_validate(r) for r in rows]


@router.post("/versions/{version_id}/restore", response_model=AdminContentItemOut)
def admin_restore_version(
    version_id: str,
    user: AdminUser = Depends(require_roles(UserRole.EDITOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminContentItemOut:
    return restore_version(db, user=user, version_id=version_id)


@router.get("/users", response_model=list[AdminUserOut])
def admin_list_users(
    _user: AdminUser = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[AdminUserOut]:
    rows = db.execute(select(AdminUser).order_by(AdminUser.created_at.asc())).scalars()
    return [AdminUserOut.model_validate(r) for r in rows]


@router.post("/users", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminUserCreate,
    user: AdminUser = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AdminUserOut:
    created = create_admin_user(db, actor=user, payload=payload)
    return AdminUserOut.model_validate(created)
