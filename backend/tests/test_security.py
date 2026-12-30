from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import has_transaction_intent, mask_sensitive_text
from app.models import Feedback


def test_mask_sensitive_secrets_tc9() -> None:
    cases = [
        ("Here is my OTP 482910 please check", "482910"),
        ("My ATM PIN is 1234", "1234"),
        ("CVV: 987 and password = mySecret99", "987"),
        ("Account number 12345678901234", "12345678901234"),
        ("Aadhaar 1234 5678 9012", "5678"),
    ]
    for raw, secret_piece in cases:
        res = mask_sensitive_text(raw)
        assert res.had_sensitive_data is True
        assert secret_piece not in res.masked_text
        assert "REDACTED" in res.masked_text


def test_normal_text_not_redacted() -> None:
    res = mask_sensitive_text("What documents do I need for KYC update?")
    assert res.had_sensitive_data is False
    assert res.masked_text == "What documents do I need for KYC update?"


def test_transaction_intent_detection_tc10() -> None:
    assert has_transaction_intent("Please send money to my friend") is True
    assert has_transaction_intent("Can you check my balance?") is True
    assert has_transaction_intent("What is KYC?") is False


def test_feedback_masks_secrets_before_saving(client: TestClient, db_session: Session) -> None:
    res = client.post(
        "/api/v1/feedback",
        json={
            "language_code": "en",
            "feedback_type": "wrong_info",
            "message": "My PIN is 4321 and the page showed wrong KYC info.",
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["had_redacted_secrets"] is True
    assert data["warning"] is not None

    saved = db_session.execute(select(Feedback).where(Feedback.id == data["id"])).scalar_one()
    assert "4321" not in saved.message
    assert "[REDACTED]" in saved.message
