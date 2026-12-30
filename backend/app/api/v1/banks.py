from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.content import BankOut, BranchOut
from app.services.content_service import list_banks, list_branches

router = APIRouter(prefix="/banks", tags=["banks"])


@router.get("", response_model=list[BankOut])
def get_banks(
    q: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
) -> list[BankOut]:
    settings = get_settings()
    return list_banks(db, query=q, is_production=settings.is_production)


@router.get("/{bank_id}/branches", response_model=list[BranchOut])
def get_bank_branches(
    bank_id: str,
    db: Session = Depends(get_db),
) -> list[BranchOut]:
    """Return verified branches and counter details for a bank (FR-13, BR-5)."""
    settings = get_settings()
    return list_branches(db, bank_id=bank_id, is_production=settings.is_production)
