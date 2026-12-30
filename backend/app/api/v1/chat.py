from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.auth import client_ip_from_request, rate_limiter
from app.core.config import get_settings
from app.core.database import get_db
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.rag_service import answer_question

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("", response_model=ChatResponse)
def chat_ask(
    payload: ChatRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ChatResponse:
    """Grounded AI chatbot answering strictly from verified stored content (Sec 9.2)."""
    settings = get_settings()
    ip = client_ip_from_request(request)
    rate_limiter.check(
        f"chat:{ip}",
        max_requests=settings.chat_rate_limit_per_min,
        window_seconds=60,
    )
    return answer_question(db, payload)
