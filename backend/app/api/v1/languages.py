from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.content import LanguageOut
from app.services.content_service import list_languages

router = APIRouter(prefix="/languages", tags=["languages"])


@router.get("", response_model=list[LanguageOut])
def get_languages(db: Session = Depends(get_db)) -> list[LanguageOut]:
    """Return active languages (Tamil, English, and future DB-added languages)."""
    return list_languages(db)
