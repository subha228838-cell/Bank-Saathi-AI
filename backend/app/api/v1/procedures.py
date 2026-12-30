from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.content import ProcedureDetailOut, StaffCardOut
from app.services.content_service import get_procedure_detail, get_staff_card

router = APIRouter(prefix="/procedures", tags=["procedures"])


@router.get("/{service_slug}", response_model=ProcedureDetailOut)
def get_procedure(
    service_slug: str,
    bank_id: str | None = Query(default=None, max_length=64),
    branch_id: str | None = Query(default=None, max_length=64),
    lang: str = Query(default="en", max_length=16),
    customer_type: str = Query(default="general", max_length=64),
    db: Session = Depends(get_db),
) -> ProcedureDetailOut:
    """Return verified bank-specific procedure or fall back to verified common guidance."""
    settings = get_settings()
    detail = get_procedure_detail(
        db,
        service_slug=service_slug,
        bank_id=bank_id,
        branch_id=branch_id,
        lang=lang,
        customer_type=customer_type,
        is_production=settings.is_production,
    )
    if detail is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No verified guidance is currently available for this service.",
        )
    return detail


@router.get("/{service_slug}/staff-card", response_model=StaffCardOut)
def get_procedure_staff_card(
    service_slug: str,
    bank_id: str | None = Query(default=None, max_length=64),
    lang: str = Query(default="en", max_length=16),
    db: Session = Depends(get_db),
) -> StaffCardOut:
    """Return bilingual Show-to-Staff request card (WF 09, FR-38)."""
    settings = get_settings()
    card = get_staff_card(
        db,
        service_slug=service_slug,
        bank_id=bank_id,
        lang=lang,
        is_production=settings.is_production,
    )
    if card is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No verified service found for this staff card.",
        )
    return card
