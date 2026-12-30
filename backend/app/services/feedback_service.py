from sqlalchemy.orm import Session

from app.core.enums import FeedbackStatus
from app.core.security import mask_sensitive_text
from app.models import Feedback
from app.schemas.content import FeedbackCreate, FeedbackOut


def create_feedback(db: Session, payload: FeedbackCreate) -> FeedbackOut:
    """Persist user feedback after strictly masking any secrets or ID numbers (SEC-6)."""
    mask_result = mask_sensitive_text(payload.message)
    record = Feedback(
        entity_type=payload.entity_type,
        entity_id=payload.entity_id,
        language_code=payload.language_code,
        feedback_type=payload.feedback_type,
        message=mask_result.masked_text,
        had_redacted_secrets=mask_result.had_sensitive_data,
        status=FeedbackStatus.OPEN.value,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    warning = None
    if mask_result.had_sensitive_data:
        warning = (
            "Sensitive details (such as OTP, PIN, CVV, password, or account/ID numbers) "
            "were removed automatically before saving. Never share these with anyone."
            if payload.language_code != "ta"
            else (
                "OTP, PIN, CVV, கடவுச்சொல் அல்லது கணக்கு எண்கள் போன்ற ரகசியத் தகவல்கள் "
                "தானாக நீக்கப்பட்டன. இவற்றை யாரிடமும் பகிர வேண்டாம்."
            )
        )

    return FeedbackOut(
        id=record.id,
        status=record.status,
        had_redacted_secrets=record.had_redacted_secrets,
        warning=warning,
        created_at=record.created_at,
    )
