from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.auth import client_ip_from_request, rate_limiter
from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.content import FeedbackCreate, FeedbackOut
from app.services.feedback_service import create_feedback

router = APIRouter(prefix="/feedback", tags=["feedback"])


@router.post("", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: FeedbackCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> FeedbackOut:
    """Record a user report of wrong or outdated information (secrets masked, rate limited)."""
    settings = get_settings()
    ip = client_ip_from_request(request)
    rate_limiter.check(
        f"feedback:{ip}",
        max_requests=settings.feedback_rate_limit_per_min,
        window_seconds=60,
    )
    return create_feedback(db, payload)
