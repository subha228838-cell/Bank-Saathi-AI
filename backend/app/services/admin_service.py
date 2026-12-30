"""RBAC Admin content management, verification workflow, versioning & audit log (FR-64..FR-70)."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.auth import hash_password
from app.core.enums import ContentStatus, UserRole
from app.models import (
    AdminUser,
    AuditLog,
    Bank,
    ContentVersion,
    Document,
    Feedback,
    Form,
    Procedure,
    Service,
    Source,
    StaffPhrase,
    Translation,
)
from app.schemas.admin import (
    AdminContentCreate,
    AdminContentItemOut,
    AdminContentUpdate,
    AdminOverviewOut,
    AdminSourceOut,
    AdminTransitionRequest,
    AdminUserCreate,
    AuditLogOut,
)

MODEL_MAP = {
    "bank": Bank,
    "service": Service,
    "procedure": Procedure,
    "document": Document,
    "form": Form,
    "staff_phrase": StaffPhrase,
}


def _safe_get(db: Session, model: Any, entity_id: str) -> Any:
    """Safely fetch by UUID primary key without crashing on malformed UUID strings."""
    try:
        UUID(str(entity_id))
    except (ValueError, TypeError):
        return None
    return db.get(model, entity_id)


def _record_audit(
    db: Session,
    *,
    user: AdminUser,
    action: str,
    entity_type: str,
    entity_id: str,
    diff: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user.id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            diff_json=diff,
        )
    )


def _get_text(db: Session, entity_type: str, entity_id: str, field_name: str, lang: str) -> str:
    row = db.execute(
        select(Translation).where(
            Translation.entity_type == entity_type,
            Translation.entity_id == entity_id,
            Translation.field_name == field_name,
            Translation.language_code == lang,
        )
    ).scalar_one_or_none()
    return row.translated_text if row else ""


def _upsert_translation_admin(
    db: Session,
    *,
    entity_type: str,
    entity_id: str,
    field_name: str,
    lang: str,
    text: str,
    status_val: str,
    reviewer_id: str | None = None,
) -> None:
    row = db.execute(
        select(Translation).where(
            Translation.entity_type == entity_type,
            Translation.entity_id == entity_id,
            Translation.field_name == field_name,
            Translation.language_code == lang,
        )
    ).scalar_one_or_none()
    if row:
        row.translated_text = text
        row.status = status_val
        if reviewer_id:
            row.reviewer_id = reviewer_id
    else:
        db.add(
            Translation(
                entity_type=entity_type,
                entity_id=entity_id,
                field_name=field_name,
                language_code=lang,
                translated_text=text,
                is_machine_draft=False,
                reviewer_id=reviewer_id,
                status=status_val,
            )
        )


def _title_field(entity_type: str) -> tuple[str, str]:
    if entity_type in {"service", "document"}:
        return "name", "short_description" if entity_type == "service" else "explanation"
    if entity_type == "staff_phrase":
        return "phrase", "simple_meaning"
    if entity_type == "form":
        return "title", "subtitle"
    return "title", "summary"


def _snapshot_entity(db: Session, entity_type: str, obj: Any) -> dict[str, Any]:
    title_f, desc_f = _title_field(entity_type)
    if entity_type == "bank":
        title_en = obj.name
        title_ta = _get_text(db, "bank", obj.id, "name", "ta")
        desc_en = ""
        desc_ta = ""
    else:
        title_en = _get_text(db, entity_type, obj.id, title_f, "en")
        title_ta = _get_text(db, entity_type, obj.id, title_f, "ta")
        desc_en = _get_text(db, entity_type, obj.id, desc_f, "en")
        desc_ta = _get_text(db, entity_type, obj.id, desc_f, "ta")
    return {
        "entity_type": entity_type,
        "id": obj.id,
        "status": obj.status,
        "version": getattr(obj, "version", 1),
        "source_id": getattr(obj, "source_id", None),
        "last_checked_at": (
            obj.last_checked_at.isoformat() if getattr(obj, "last_checked_at", None) else None
        ),
        "review_due_at": (
            obj.review_due_at.isoformat() if getattr(obj, "review_due_at", None) else None
        ),
        "title_en": title_en,
        "title_ta": title_ta,
        "description_en": desc_en,
        "description_ta": desc_ta,
    }


def _to_item_out(db: Session, entity_type: str, obj: Any) -> AdminContentItemOut:
    title_f, desc_f = _title_field(entity_type)
    if entity_type == "bank":
        slug_or_key = obj.slug
        title_en = obj.name
        title_ta = _get_text(db, "bank", obj.id, "name", "ta") or obj.name
    else:
        slug_or_key = getattr(obj, "slug", obj.id[:8])
        title_en = _get_text(db, entity_type, obj.id, title_f, "en") or slug_or_key
        title_ta = _get_text(db, entity_type, obj.id, title_f, "ta")

    source_id = getattr(obj, "source_id", None)
    source = db.get(Source, source_id) if source_id else None

    extra: dict[str, Any] = {
        "description_en": _get_text(db, entity_type, obj.id, desc_f, "en"),
        "description_ta": _get_text(db, entity_type, obj.id, desc_f, "ta"),
    }
    if entity_type == "bank":
        extra["official_website"] = obj.official_website

    return AdminContentItemOut(
        id=obj.id,
        entity_type=entity_type,  # type: ignore[arg-type]
        slug_or_key=slug_or_key,
        title_en=title_en,
        title_ta=title_ta,
        status=obj.status,
        version=getattr(obj, "version", None),
        source_id=source_id,
        source_title=source.title if source else None,
        last_checked_at=getattr(obj, "last_checked_at", None),
        review_due_at=getattr(obj, "review_due_at", None),
        is_sample=bool(getattr(obj, "is_sample", False)),
        extra=extra,
    )


def get_admin_overview(db: Session, user: AdminUser) -> AdminOverviewOut:
    counts = {s.value: 0 for s in ContentStatus}
    today = date.today()
    soon = today + timedelta(days=30)
    due_count = 0

    for model in (Bank, Service, Procedure, Document, Form, StaffPhrase):
        rows = db.execute(select(model)).scalars()
        for row in rows:
            st = row.status
            if st in counts:
                counts[st] += 1
            due_date = getattr(row, "review_due_at", None)
            if st == ContentStatus.VERIFIED.value and due_date and due_date <= soon:
                due_count += 1

    open_fb = db.execute(
        select(func.count(Feedback.id)).where(Feedback.status == "open")
    ).scalar_one()
    audit_count = db.execute(select(func.count(AuditLog.id))).scalar_one()

    return AdminOverviewOut(
        counts_by_status=counts,
        due_for_review_count=due_count,
        open_feedback_count=open_fb,
        total_audit_logs=audit_count,
        role=user.role,
    )


def list_sources_admin(db: Session) -> list[AdminSourceOut]:
    rows = db.execute(select(Source).order_by(Source.last_checked_at.desc())).scalars()
    return [AdminSourceOut.model_validate(r) for r in rows]


def list_content_admin(
    db: Session,
    *,
    entity_type: str | None = None,
    status_filter: str | None = None,
) -> list[AdminContentItemOut]:
    types = [entity_type] if entity_type in MODEL_MAP else list(MODEL_MAP.keys())
    items: list[AdminContentItemOut] = []
    for et in types:
        model = MODEL_MAP[et]
        stmt = select(model)
        if status_filter:
            stmt = stmt.where(model.status == status_filter)
        for obj in db.execute(stmt).scalars():
            items.append(_to_item_out(db, et, obj))
    return items


def list_due_for_review(db: Session, *, within_days: int = 30) -> list[AdminContentItemOut]:
    cutoff = date.today() + timedelta(days=within_days)
    items: list[AdminContentItemOut] = []
    for et, model in MODEL_MAP.items():
        if not hasattr(model, "review_due_at"):
            continue
        rows = db.execute(
            select(model).where(
                model.status == ContentStatus.VERIFIED.value,
                model.review_due_at.is_not(None),
                model.review_due_at <= cutoff,
            )
        ).scalars()
        for obj in rows:
            items.append(_to_item_out(db, et, obj))
    return items


def create_content_draft(
    db: Session,
    *,
    user: AdminUser,
    payload: AdminContentCreate,
) -> AdminContentItemOut:
    """Create new content ALWAYS in `draft` state (TC-13 — editors cannot self-publish)."""
    if user.role not in {UserRole.EDITOR.value, UserRole.ADMIN.value}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only editors or admins can create content.",
        )

    source = _safe_get(db, Source, payload.source_id)
    if source is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Every banking record must link to a valid official source (DR-1).",
        )

    et = payload.entity_type
    if et == "bank":
        if db.execute(select(Bank).where(Bank.slug == payload.slug)).scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Bank slug already exists.")
        obj: Any = Bank(
            slug=payload.slug,
            name=payload.title_en,
            official_website=payload.official_website or source.url,
            status=ContentStatus.DRAFT.value,
            source_id=source.id,
            last_checked_at=payload.last_checked_at,
            review_due_at=payload.review_due_at,
            is_sample=payload.is_sample,
        )
        db.add(obj)
        db.flush()
        _upsert_translation_admin(
            db, entity_type="bank", entity_id=obj.id, field_name="name", lang="ta",
            text=payload.title_ta, status_val=ContentStatus.DRAFT.value,
        )
    elif et == "service":
        if db.execute(select(Service).where(Service.slug == payload.slug)).scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Service slug already exists.")
        obj = Service(
            slug=payload.slug,
            icon_key=payload.icon_key,
            display_order=99,
            is_primary_tile=False,
            is_available_phase1=False,
            status=ContentStatus.DRAFT.value,
            is_sample=payload.is_sample,
        )
        db.add(obj)
        db.flush()
    elif et == "document":
        if db.execute(select(Document).where(Document.slug == payload.slug)).scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Document slug already exists.")
        obj = Document(
            slug=payload.slug,
            icon_key=payload.icon_key,
            source_id=source.id,
            status=ContentStatus.DRAFT.value,
            last_checked_at=payload.last_checked_at,
            is_sample=payload.is_sample,
        )
        db.add(obj)
        db.flush()
    elif et == "staff_phrase":
        if db.execute(
            select(StaffPhrase).where(StaffPhrase.slug == payload.slug)
        ).scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Staff phrase slug already exists.")
        obj = StaffPhrase(
            slug=payload.slug,
            source_id=source.id,
            status=ContentStatus.DRAFT.value,
            is_sample=payload.is_sample,
        )
        db.add(obj)
        db.flush()
    elif et == "procedure":
        svc = db.execute(
            select(Service).where(Service.slug == (payload.service_slug or "account-opening"))
        ).scalar_one_or_none()
        if svc is None:
            raise HTTPException(status_code=400, detail="Valid service_slug is required.")
        if payload.bank_id is not None and _safe_get(db, Bank, payload.bank_id) is None:
            raise HTTPException(status_code=400, detail="Valid bank_id is required.")
        obj = Procedure(
            service_id=svc.id,
            bank_id=payload.bank_id,
            customer_type="general",
            version=1,
            status=ContentStatus.DRAFT.value,
            source_id=source.id,
            last_checked_at=payload.last_checked_at,
            review_due_at=payload.review_due_at,
            is_sample=payload.is_sample,
        )
        db.add(obj)
        db.flush()
    elif et == "form":
        svc = db.execute(
            select(Service).where(Service.slug == (payload.service_slug or "account-opening"))
        ).scalar_one_or_none()
        if svc is None:
            raise HTTPException(status_code=400, detail="Valid service_slug is required.")
        if payload.bank_id is not None and _safe_get(db, Bank, payload.bank_id) is None:
            raise HTTPException(status_code=400, detail="Valid bank_id is required.")
        obj = Form(
            slug=payload.slug,
            service_id=svc.id,
            bank_id=payload.bank_id,
            version=1,
            status=ContentStatus.DRAFT.value,
            source_id=source.id,
            last_checked_at=payload.last_checked_at,
            review_due_at=payload.review_due_at,
            is_sample=payload.is_sample,
        )
        db.add(obj)
        db.flush()
    else:
        raise HTTPException(status_code=400, detail="Unsupported entity_type.")

    if et != "bank":
        title_f, desc_f = _title_field(et)
        _upsert_translation_admin(
            db, entity_type=et, entity_id=obj.id, field_name=title_f, lang="en",
            text=payload.title_en, status_val=ContentStatus.DRAFT.value,
        )
        _upsert_translation_admin(
            db, entity_type=et, entity_id=obj.id, field_name=title_f, lang="ta",
            text=payload.title_ta, status_val=ContentStatus.DRAFT.value,
        )
        if payload.description_en:
            _upsert_translation_admin(
                db, entity_type=et, entity_id=obj.id, field_name=desc_f, lang="en",
                text=payload.description_en, status_val=ContentStatus.DRAFT.value,
            )
        if payload.description_ta:
            _upsert_translation_admin(
                db, entity_type=et, entity_id=obj.id, field_name=desc_f, lang="ta",
                text=payload.description_ta, status_val=ContentStatus.DRAFT.value,
            )

    db.add(
        ContentVersion(
            entity_type=et,
            entity_id=obj.id,
            version=getattr(obj, "version", 1),
            snapshot_json=_snapshot_entity(db, et, obj),
            created_by=user.id,
        )
    )
    _record_audit(
        db, user=user, action="create_draft", entity_type=et, entity_id=obj.id,
        diff={"status": "draft", "slug": payload.slug},
    )
    db.commit()
    return _to_item_out(db, et, obj)


def update_content_item(
    db: Session,
    *,
    user: AdminUser,
    entity_type: str,
    entity_id: str,
    payload: AdminContentUpdate,
) -> AdminContentItemOut:
    if user.role not in {UserRole.EDITOR.value, UserRole.ADMIN.value}:
        raise HTTPException(status_code=403, detail="Only editors or admins can update content.")
    model = MODEL_MAP.get(entity_type)
    if model is None:
        raise HTTPException(status_code=400, detail="Unsupported entity_type.")
    obj = _safe_get(db, model, entity_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="Record not found.")

    before = _snapshot_entity(db, entity_type, obj)

    if payload.source_id is not None:
        if _safe_get(db, Source, payload.source_id) is None:
            raise HTTPException(status_code=400, detail="Invalid source_id.")
        if hasattr(obj, "source_id"):
            obj.source_id = payload.source_id
    if payload.last_checked_at is not None and hasattr(obj, "last_checked_at"):
        obj.last_checked_at = payload.last_checked_at
    if payload.review_due_at is not None and hasattr(obj, "review_due_at"):
        obj.review_due_at = payload.review_due_at
    if payload.official_website is not None and entity_type == "bank":
        obj.official_website = payload.official_website

    title_f, desc_f = _title_field(entity_type)
    if payload.title_en is not None:
        if entity_type == "bank":
            obj.name = payload.title_en
        else:
            _upsert_translation_admin(
                db, entity_type=entity_type, entity_id=obj.id, field_name=title_f, lang="en",
                text=payload.title_en, status_val=ContentStatus.DRAFT.value,
            )
    if payload.title_ta is not None:
        fname = "name" if entity_type == "bank" else title_f
        _upsert_translation_admin(
            db, entity_type=entity_type, entity_id=obj.id, field_name=fname, lang="ta",
            text=payload.title_ta, status_val=ContentStatus.DRAFT.value,
        )
    if payload.description_en is not None and entity_type != "bank":
        _upsert_translation_admin(
            db, entity_type=entity_type, entity_id=obj.id, field_name=desc_f, lang="en",
            text=payload.description_en, status_val=ContentStatus.DRAFT.value,
        )
    if payload.description_ta is not None and entity_type != "bank":
        _upsert_translation_admin(
            db, entity_type=entity_type, entity_id=obj.id, field_name=desc_f, lang="ta",
            text=payload.description_ta, status_val=ContentStatus.DRAFT.value,
        )

    # Editing resets record to draft for re-verification & bumps version (FR-45, FR-66)
    obj.status = ContentStatus.DRAFT.value
    if hasattr(obj, "version"):
        obj.version = int(obj.version) + 1

    after = _snapshot_entity(db, entity_type, obj)
    db.add(
        ContentVersion(
            entity_type=entity_type,
            entity_id=obj.id,
            version=getattr(obj, "version", 1),
            snapshot_json=after,
            created_by=user.id,
        )
    )
    _record_audit(
        db, user=user, action="update_content", entity_type=entity_type, entity_id=obj.id,
        diff={"before_status": before["status"], "after_status": obj.status},
    )
    db.commit()
    return _to_item_out(db, entity_type, obj)


def transition_content_status(
    db: Session,
    *,
    user: AdminUser,
    entity_type: str,
    entity_id: str,
    payload: AdminTransitionRequest,
) -> AdminContentItemOut:
    """Enforce SRS Sec 6.3 verification workflow strictly by role (FR-66, FR-67, TC-13).

    draft -> approved (reviewer)
    approved -> translation_approved (language_reviewer)
    translation_approved -> verified (reviewer or admin; requires source + date + en/ta text)
    verified -> expired (reviewer or admin)
    any -> draft (editor returns draft, reviewer/lang_reviewer returns with comments)
    """
    model = MODEL_MAP.get(entity_type)
    if model is None:
        raise HTTPException(status_code=400, detail="Unsupported entity_type.")
    obj = _safe_get(db, model, entity_id)
    if obj is None:
        raise HTTPException(status_code=404, detail="Record not found.")

    current = obj.status
    target = payload.target_status
    role = user.role

    # Editor can NEVER approve, verify, or expire (TC-13)
    if role == UserRole.EDITOR.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Editors cannot approve, publish, or expire content without review (TC-13).",
        )

    allowed = False
    if target == ContentStatus.APPROVED.value:
        allowed = current == ContentStatus.DRAFT.value and role in {
            UserRole.REVIEWER.value,
            UserRole.ADMIN.value,
        }
    elif target == ContentStatus.TRANSLATION_APPROVED.value:
        allowed = current == ContentStatus.APPROVED.value and role in {
            UserRole.LANGUAGE_REVIEWER.value,
            UserRole.ADMIN.value,
        }
    elif target == ContentStatus.VERIFIED.value:
        allowed = current == ContentStatus.TRANSLATION_APPROVED.value and role in {
            UserRole.REVIEWER.value,
            UserRole.ADMIN.value,
        }
    elif target == ContentStatus.EXPIRED.value:
        allowed = current == ContentStatus.VERIFIED.value and role in {
            UserRole.REVIEWER.value,
            UserRole.ADMIN.value,
        }
    elif target == ContentStatus.DRAFT.value:
        allowed = role in {
            UserRole.REVIEWER.value,
            UserRole.LANGUAGE_REVIEWER.value,
            UserRole.ADMIN.value,
        }

    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Transition {current} -> {target} is not allowed for role '{role}'.",
        )

    # Mandatory checks before publishing (DR-1, DR-2)
    if target == ContentStatus.VERIFIED.value:
        if hasattr(obj, "source_id") and not obj.source_id:
            raise HTTPException(
                status_code=400, detail="Cannot publish without an official source (DR-1)."
            )
        if hasattr(obj, "last_checked_at") and not obj.last_checked_at:
            raise HTTPException(
                status_code=400, detail="Cannot publish without a last-checked date (DR-2)."
            )
        if entity_type != "bank":
            title_f, _ = _title_field(entity_type)
            en_title = _get_text(db, entity_type, obj.id, title_f, "en")
            ta_title = _get_text(db, entity_type, obj.id, title_f, "ta")
            if not en_title or not ta_title:
                raise HTTPException(
                    status_code=400,
                    detail="Both English and Tamil titles are required before publishing.",
                )

    obj.status = target

    # Sync associated translations when approving Tamil / publishing / expiring / returning to draft
    if target in {
        ContentStatus.TRANSLATION_APPROVED.value,
        ContentStatus.VERIFIED.value,
        ContentStatus.EXPIRED.value,
        ContentStatus.DRAFT.value,
    }:
        t_rows = db.execute(
            select(Translation).where(
                Translation.entity_type == entity_type,
                Translation.entity_id == obj.id,
            )
        ).scalars()
        for t_row in t_rows:
            t_row.status = target
            if target in {ContentStatus.TRANSLATION_APPROVED.value, ContentStatus.VERIFIED.value}:
                t_row.reviewer_id = user.id

    _record_audit(
        db,
        user=user,
        action=f"transition_{current}_to_{target}",
        entity_type=entity_type,
        entity_id=obj.id,
        diff={"from": current, "to": target, "note": payload.note},
    )
    db.commit()
    return _to_item_out(db, entity_type, obj)


def restore_version(
    db: Session,
    *,
    user: AdminUser,
    version_id: str,
) -> AdminContentItemOut:
    if user.role not in {UserRole.EDITOR.value, UserRole.ADMIN.value}:
        raise HTTPException(status_code=403, detail="Only editors or admins can restore versions.")
    ver = _safe_get(db, ContentVersion, version_id)
    if ver is None:
        raise HTTPException(status_code=404, detail="Version snapshot not found.")
    snap = ver.snapshot_json
    update_payload = AdminContentUpdate(
        title_en=snap.get("title_en") or None,
        title_ta=snap.get("title_ta") or None,
        description_en=snap.get("description_en"),
        description_ta=snap.get("description_ta"),
        source_id=snap.get("source_id"),
    )
    item = update_content_item(
        db,
        user=user,
        entity_type=ver.entity_type,
        entity_id=ver.entity_id,
        payload=update_payload,
    )
    _record_audit(
        db,
        user=user,
        action="restore_version",
        entity_type=ver.entity_type,
        entity_id=ver.entity_id,
        diff={"restored_from_version": ver.version},
    )
    db.commit()
    return item


def list_audit_logs(db: Session, *, limit: int = 100) -> list[AuditLogOut]:
    rows = list(
        db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)).scalars()
    )
    user_ids = {r.user_id for r in rows if r.user_id}
    users = (
        {
            u.id: u.name
            for u in db.execute(select(AdminUser).where(AdminUser.id.in_(user_ids))).scalars()
        }
        if user_ids
        else {}
    )
    return [
        AuditLogOut(
            id=r.id,
            user_id=r.user_id,
            user_name=users.get(r.user_id) if r.user_id else None,
            action=r.action,
            entity_type=r.entity_type,
            entity_id=r.entity_id,
            diff_json=r.diff_json,
            created_at=r.created_at,
        )
        for r in rows
    ]


def create_admin_user(db: Session, *, actor: AdminUser, payload: AdminUserCreate) -> AdminUser:
    if actor.role != UserRole.ADMIN.value:
        raise HTTPException(status_code=403, detail="Only admins can create user accounts.")
    email_norm = payload.email.strip().lower()
    if db.execute(select(AdminUser).where(AdminUser.email == email_norm)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email is already registered.")
    user = AdminUser(
        email=email_norm,
        name=payload.name.strip(),
        role=payload.role,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()
    _record_audit(
        db,
        user=actor,
        action="create_admin_user",
        entity_type="admin_user",
        entity_id=user.id,
        diff={"email": email_norm, "role": payload.role},
    )
    db.commit()
    db.refresh(user)
    return user
