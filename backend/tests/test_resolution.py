from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.enums import ContentStatus
from app.models import Bank, Procedure, Service, Source
from app.services.resolution import resolve_procedure


def test_skip_bank_returns_common_guidance_tc2(db_session: Session) -> None:
    proc, bank, is_common, reason = resolve_procedure(
        db_session, service_slug="account-opening", bank_id=None
    )
    assert proc is not None
    assert bank is None
    assert is_common is True
    assert reason == "bank_not_selected"
    assert proc.bank_id is None


def test_verified_bank_specific_overrides_common_br2(db_session: Session) -> None:
    bank_a = db_session.execute(
        select(Bank).where(Bank.slug == "sample-public-bank-a")
    ).scalar_one()
    proc, bank, is_common, reason = resolve_procedure(
        db_session, service_slug="account-opening", bank_id=bank_a.id
    )
    assert proc is not None
    assert bank is not None and bank.id == bank_a.id
    assert is_common is False
    assert reason is None
    assert proc.bank_id == bank_a.id


def test_unverified_bank_falls_back_to_common_tc3(db_session: Session) -> None:
    bank_c = db_session.execute(
        select(Bank).where(Bank.slug == "sample-rural-bank-c")
    ).scalar_one()
    proc, bank, is_common, reason = resolve_procedure(
        db_session, service_slug="account-opening", bank_id=bank_c.id
    )
    assert proc is not None
    assert bank is not None and bank.id == bank_c.id
    assert is_common is True
    assert reason == "no_verified_bank_details"


def test_expired_and_draft_procedures_excluded_tc12(db_session: Session) -> None:
    bank_a = db_session.execute(
        select(Bank).where(Bank.slug == "sample-public-bank-a")
    ).scalar_one()
    proc_a = db_session.execute(
        select(Procedure).where(Procedure.bank_id == bank_a.id)
    ).scalar_one()
    # Expire via status='expired'
    proc_a.status = ContentStatus.EXPIRED.value
    db_session.commit()

    proc, _bank, is_common, reason = resolve_procedure(
        db_session, service_slug="account-opening", bank_id=bank_a.id
    )
    assert proc is not None
    assert is_common is True
    assert reason == "no_verified_bank_details"

    # Also test past review_due_at even if status stays verified (DR-3)
    proc_a.status = ContentStatus.VERIFIED.value
    proc_a.review_due_at = date.today() - timedelta(days=1)
    db_session.commit()

    proc2, _bank2, is_common2, reason2 = resolve_procedure(
        db_session, service_slug="account-opening", bank_id=bank_a.id
    )
    assert proc2 is not None
    assert is_common2 is True
    assert reason2 == "no_verified_bank_details"


def test_production_mode_excludes_sample_records_dr5(db_session: Session) -> None:
    proc, _bank, _is_common, _reason = resolve_procedure(
        db_session, service_slug="account-opening", bank_id=None, is_production=True
    )
    assert proc is None
