"""Verified procedure resolution rules (BR-1, BR-2, BR-3, BR-4, DR-3, DR-5)."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.enums import ContentStatus
from app.models import Bank, Procedure, Service


def public_validity_filters(model, *, is_production: bool, today: date | None = None):
    """Return SQLAlchemy filter expressions ensuring only current verified facts show."""
    ref_date = today or date.today()
    filters = [model.status == ContentStatus.VERIFIED.value]
    if hasattr(model, "review_due_at"):
        filters.append(or_(model.review_due_at.is_(None), model.review_due_at >= ref_date))
    if is_production and hasattr(model, "is_sample"):
        filters.append(model.is_sample.is_(False))
    return and_(*filters)


def resolve_procedure(
    db: Session,
    *,
    service_slug: str,
    bank_id: str | None = None,
    customer_type: str = "general",
    is_production: bool = False,
    today: date | None = None,
) -> tuple[Procedure | None, Bank | None, bool, str | None]:
    """Resolve the active verified procedure for a service & optional bank.

    Returns:
        (procedure, requested_bank, is_common, fallback_reason)
    """
    ref_date = today or date.today()
    service = db.execute(
        select(Service).where(
            Service.slug == service_slug,
            public_validity_filters(Service, is_production=is_production, today=ref_date),
        )
    ).scalar_one_or_none()
    if service is None:
        return None, None, True, None

    requested_bank: Bank | None = None
    if bank_id:
        valid_bank_id = False
        try:
            UUID(str(bank_id))
            valid_bank_id = True
        except (ValueError, TypeError):
            valid_bank_id = False
        if valid_bank_id:
            requested_bank = db.execute(
                select(Bank).where(
                    Bank.id == bank_id,
                    public_validity_filters(Bank, is_production=is_production, today=ref_date),
                )
            ).scalar_one_or_none()
        if requested_bank is not None:
            bank_proc = (
                db.execute(
                    select(Procedure)
                    .where(
                        Procedure.service_id == service.id,
                        Procedure.bank_id == requested_bank.id,
                        Procedure.customer_type == customer_type,
                        public_validity_filters(
                            Procedure, is_production=is_production, today=ref_date
                        ),
                    )
                    .order_by(Procedure.version.desc())
                )
                .scalars()
                .first()
            )
            if bank_proc is not None:
                return bank_proc, requested_bank, False, None

    # Fall back to verified common guidance (bank_id IS NULL)
    common_proc = (
        db.execute(
            select(Procedure)
            .where(
                Procedure.service_id == service.id,
                Procedure.bank_id.is_(None),
                Procedure.customer_type == customer_type,
                public_validity_filters(Procedure, is_production=is_production, today=ref_date),
            )
            .order_by(Procedure.version.desc())
        )
        .scalars()
        .first()
    )
    if common_proc is None:
        return None, requested_bank, True, None

    fallback_reason = "no_verified_bank_details" if requested_bank is not None else "bank_not_selected"
    return common_proc, requested_bank, True, fallback_reason
