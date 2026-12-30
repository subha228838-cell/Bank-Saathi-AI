from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.content import ServiceOut
from app.services.content_service import list_services

router = APIRouter(prefix="/services", tags=["services"])


@router.get("", response_model=list[ServiceOut])
def get_services(
    lang: str = Query(default="en", max_length=16),
    db: Session = Depends(get_db),
) -> list[ServiceOut]:
    settings = get_settings()
    return list_services(db, lang=lang, is_production=settings.is_production)
