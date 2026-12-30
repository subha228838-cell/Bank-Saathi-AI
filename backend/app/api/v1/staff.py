from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.content import StaffPhraseOut
from app.services.content_service import list_staff_phrases

router = APIRouter(prefix="/staff-phrases", tags=["staff-help"])


@router.get("", response_model=list[StaffPhraseOut])
def get_staff_phrases(
    q: str | None = Query(default=None, max_length=120),
    lang: str = Query(default="en", max_length=16),
    db: Session = Depends(get_db),
) -> list[StaffPhraseOut]:
    """Return plain-language explanations of common staff phrases (WF 10, FR-39)."""
    settings = get_settings()
    return list_staff_phrases(db, query=q, lang=lang, is_production=settings.is_production)
