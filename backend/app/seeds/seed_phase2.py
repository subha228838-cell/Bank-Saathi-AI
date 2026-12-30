"""Idempotent Phase 2 SAMPLE seed loader (extends Phase 1 safely).

Run from backend/:
    python -m app.seeds.seed_phase2

Dev admin accounts are ONLY created when APP_ENV != 'production' and use
passwords from environment variables (or generated random dev credentials
printed once to stdout — never hardcoded production secrets).
"""

from __future__ import annotations

import json
import os
import secrets
from datetime import date
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import hash_password
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.enums import ContentStatus, UserRole
from app.models import (
    AdminUser,
    Document,
    Form,
    FormField,
    Procedure,
    ProcedureDocument,
    Service,
    Source,
    StaffPhrase,
    Step,
)
from app.seeds.seed_phase1 import _parse_date, _upsert_translation, seed_database as seed_phase1

PHASE2_DATA_FILE = Path(__file__).parent / "data" / "phase2_sample.json"


def seed_phase2_data(db: Session, data_path: Path = PHASE2_DATA_FILE) -> None:
    # Ensure Phase 1 foundation exists first (idempotent)
    seed_phase1(db)

    payload = json.loads(data_path.read_text(encoding="utf-8"))

    # Load all existing sources into map
    source_map: dict[str, Source] = {}
    for src in db.execute(select(Source)).scalars():
        if "Basic Banking" in src.title:
            source_map["rbi-basic"] = src
        elif "KYC Guide" in src.title:
            source_map["rbi-kyc"] = src

    for src in payload["sources"]:
        existing = db.execute(
            select(Source).where(Source.title == src["title"])
        ).scalar_one_or_none()
        if existing is None:
            existing = Source(
                title=src["title"],
                url=src["url"],
                publisher=src["publisher"],
                source_type=src["source_type"],
                last_checked_at=date.fromisoformat(src["last_checked_at"]),
                review_due_at=_parse_date(src.get("review_due_at")),
                is_sample=src.get("is_sample", True),
            )
            db.add(existing)
            db.flush()
        source_map[src["key"]] = existing

    # Load existing services & docs
    service_map = {s.slug: s for s in db.execute(select(Service)).scalars()}
    doc_map = {d.slug: d for d in db.execute(select(Document)).scalars()}

    # Add Phase 2 documents
    for doc in payload["documents"]:
        src = source_map[doc["source_key"]]
        existing = doc_map.get(doc["slug"])
        if existing is None:
            existing = Document(
                slug=doc["slug"],
                icon_key=doc["icon_key"],
                source_id=src.id,
                status=ContentStatus.VERIFIED.value,
                last_checked_at=src.last_checked_at,
                is_sample=doc.get("is_sample", True),
            )
            db.add(existing)
            db.flush()
            doc_map[doc["slug"]] = existing
        for lang_code, fields in doc["translations"].items():
            for fname, text in fields.items():
                _upsert_translation(
                    db,
                    entity_type="document",
                    entity_id=existing.id,
                    field_name=fname,
                    language_code=lang_code,
                    text=text,
                )

    # Add remaining 4 verified common procedures
    for proc_data in payload["procedures"]:
        svc = service_map[proc_data["service_slug"]]
        src = source_map[proc_data["source_key"]]

        existing_proc = db.execute(
            select(Procedure).where(
                Procedure.service_id == svc.id,
                Procedure.bank_id.is_(None),
                Procedure.customer_type == proc_data["customer_type"],
                Procedure.version == proc_data["version"],
            )
        ).scalar_one_or_none()
        if existing_proc is not None:
            continue

        proc = Procedure(
            service_id=svc.id,
            bank_id=None,
            customer_type=proc_data["customer_type"],
            version=proc_data["version"],
            status=proc_data["status"],
            source_id=src.id,
            last_checked_at=date.fromisoformat(proc_data["last_checked_at"]),
            review_due_at=_parse_date(proc_data.get("review_due_at")),
            is_sample=proc_data.get("is_sample", True),
        )
        db.add(proc)
        db.flush()

        for lang_code, fields in proc_data["translations"].items():
            for fname, text in fields.items():
                _upsert_translation(
                    db,
                    entity_type="procedure",
                    entity_id=proc.id,
                    field_name=fname,
                    language_code=lang_code,
                    text=text,
                )

        for dlink in proc_data["documents"]:
            db.add(
                ProcedureDocument(
                    procedure_id=proc.id,
                    document_id=doc_map[dlink["slug"]].id,
                    is_required=dlink["is_required"],
                    copies_needed=dlink["copies_needed"],
                    alternative_document_id=(
                        doc_map[dlink["alternative_slug"]].id
                        if dlink.get("alternative_slug")
                        else None
                    ),
                    display_order=dlink["order"],
                )
            )

        for st in proc_data["steps"]:
            step = Step(
                procedure_id=proc.id,
                step_order=st["order"],
                stage=st["stage"],
                source_id=src.id,
                status=ContentStatus.VERIFIED.value,
            )
            db.add(step)
            db.flush()
            for lang_code, fields in st["translations"].items():
                for fname, text in fields.items():
                    _upsert_translation(
                        db,
                        entity_type="step",
                        entity_id=step.id,
                        field_name=fname,
                        language_code=lang_code,
                        text=text,
                    )

    # Add field-by-field Form Guides (WF 06)
    for form_data in payload["forms"]:
        existing_form = db.execute(
            select(Form).where(Form.slug == form_data["slug"])
        ).scalar_one_or_none()
        if existing_form is not None:
            continue
        svc = service_map[form_data["service_slug"]]
        src = source_map[form_data["source_key"]]
        form_obj = Form(
            slug=form_data["slug"],
            service_id=svc.id,
            bank_id=None,
            version=form_data["version"],
            status=form_data["status"],
            source_id=src.id,
            last_checked_at=date.fromisoformat(form_data["last_checked_at"]),
            review_due_at=_parse_date(form_data.get("review_due_at")),
            is_sample=form_data.get("is_sample", True),
        )
        db.add(form_obj)
        db.flush()

        for lang_code, fields in form_data["translations"].items():
            for fname, text in fields.items():
                _upsert_translation(
                    db,
                    entity_type="form",
                    entity_id=form_obj.id,
                    field_name=fname,
                    language_code=lang_code,
                    text=text,
                )

        for fld in form_data["fields"]:
            ff = FormField(
                form_id=form_obj.id,
                field_order=fld["order"],
                field_key=fld["field_key"],
                example_value=fld["example_value"],
                confirm_with_staff=fld["confirm_with_staff"],
            )
            db.add(ff)
            db.flush()
            for lang_code, ftranslations in fld["translations"].items():
                for fname, text in ftranslations.items():
                    _upsert_translation(
                        db,
                        entity_type="form_field",
                        entity_id=ff.id,
                        field_name=fname,
                        language_code=lang_code,
                        text=text,
                    )

    # Add Staff Phrases (WF 10)
    for sp in payload["staff_phrases"]:
        existing_sp = db.execute(
            select(StaffPhrase).where(StaffPhrase.slug == sp["slug"])
        ).scalar_one_or_none()
        if existing_sp is None:
            src = source_map[sp["source_key"]]
            existing_sp = StaffPhrase(
                slug=sp["slug"],
                source_id=src.id,
                status=ContentStatus.VERIFIED.value,
                is_sample=sp.get("is_sample", True),
            )
            db.add(existing_sp)
            db.flush()
        for lang_code, fields in sp["translations"].items():
            for fname, text in fields.items():
                _upsert_translation(
                    db,
                    entity_type="staff_phrase",
                    entity_id=existing_sp.id,
                    field_name=fname,
                    language_code=lang_code,
                    text=text,
                )

    db.commit()


def seed_dev_admin_users(db: Session, *, passwords: dict[str, str] | None = None) -> dict[str, str]:
    """Create sample RBAC users for development/testing ONLY (never in production)."""
    settings = get_settings()
    if settings.is_production:
        return {}

    roles = [
        ("editor@banksaathi.local", "Sample Editor", UserRole.EDITOR.value, "DEV_EDITOR_PASSWORD"),
        ("reviewer@banksaathi.local", "Sample Reviewer", UserRole.REVIEWER.value, "DEV_REVIEWER_PASSWORD"),
        ("lang@banksaathi.local", "Sample Tamil Reviewer", UserRole.LANGUAGE_REVIEWER.value, "DEV_LANG_PASSWORD"),
        ("admin@banksaathi.local", "Sample Admin", UserRole.ADMIN.value, "DEV_ADMIN_PASSWORD"),
    ]
    created_creds: dict[str, str] = {}
    for email, name, role, env_key in roles:
        if db.execute(select(AdminUser).where(AdminUser.email == email)).scalar_one_or_none():
            continue
        pw = (passwords or {}).get(role) or os.getenv(env_key) or f"Dev-{secrets.token_urlsafe(9)}!"
        db.add(
            AdminUser(
                email=email,
                name=name,
                role=role,
                password_hash=hash_password(pw),
                is_active=True,
            )
        )
        created_creds[email] = pw
    db.commit()
    return created_creds


def main() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_phase2_data(db)
        creds = seed_dev_admin_users(db)
    print("Phase 2 SAMPLE seed completed successfully.")
    if creds:
        print("Created LOCAL DEV-ONLY admin accounts (set DEV_*_PASSWORD env vars to customize):")
        for email, pw in creds.items():
            print(f"  {email}  ->  {pw}")


if __name__ == "__main__":
    main()
