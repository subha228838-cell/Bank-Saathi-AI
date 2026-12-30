from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.content import FormDetailOut
from app.services.content_service import get_form_detail

router = APIRouter(prefix="/forms", tags=["forms"])


@router.get("/{service_slug}", response_model=FormDetailOut)
def get_form_guide(
    service_slug: str,
    bank_id: str | None = Query(default=None, max_length=64),
    lang: str = Query(default="en", max_length=16),
    db: Session = Depends(get_db),
) -> FormDetailOut:
    """Return verified field-by-field form guide with fictional SAMPLE examples (WF 06)."""
    settings = get_settings()
    form = get_form_detail(
        db,
        service_slug=service_slug,
        bank_id=bank_id,
        lang=lang,
        is_production=settings.is_production,
    )
    if form is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No verified form guide is available for this service yet.",
        )
    return form
