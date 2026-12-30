"""Idempotent Phase 1 SAMPLE data loader.

Run from backend/:
    python -m app.seeds.seed_phase1

All records are loaded from JSON so new banks, services, and languages can be
added without changing application code (FR-5, FR-15, NFR-15).
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import Base, SessionLocal, engine
from app.core.enums import ContentStatus
from app.models import (
    Bank,
    Document,
    GlossaryTerm,
    Language,
    Procedure,
    ProcedureDocument,
    Service,
    Source,
    Step,
    Translation,
)

DATA_FILE = Path(__file__).parent / "data" / "phase1_sample.json"


def _upsert_translation(
    db: Session,
    *,
    entity_type: str,
    entity_id: str,
    field_name: str,
    language_code: str,
    text: str,
    status: str = ContentStatus.VERIFIED.value,
) -> None:
    existing = db.execute(
        select(Translation).where(
            Translation.entity_type == entity_type,
            Translation.entity_id == entity_id,
            Translation.field_name == field_name,
            Translation.language_code == language_code,
        )
    ).scalar_one_or_none()
    if existing:
        existing.translated_text = text
        existing.status = status
    else:
        db.add(
            Translation(
                entity_type=entity_type,
                entity_id=entity_id,
                field_name=field_name,
                language_code=language_code,
                translated_text=text,
                is_machine_draft=False,
                status=status,
            )
        )


def _parse_date(val: str | None) -> date | None:
    return date.fromisoformat(val) if val else None


def seed_database(db: Session, data_path: Path = DATA_FILE) -> None:
    payload = json.loads(data_path.read_text(encoding="utf-8"))

    # 1. Languages
    for lang in payload["languages"]:
        existing = db.get(Language, lang["code"])
        if existing is None:
            db.add(Language(**lang, is_active=True))
    db.flush()

    # 2. Sources
    source_map: dict[str, Source] = {}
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

    # 3. Banks
    bank_map: dict[str, Bank] = {}
    for b in payload["banks"]:
        existing = db.execute(select(Bank).where(Bank.slug == b["slug"])).scalar_one_or_none()
        if existing is None:
            existing = Bank(
                slug=b["slug"],
                name=b["name"],
                official_website=b["official_website"],
                status=b["status"],
                source_id=source_map[b["source_key"]].id,
                last_checked_at=date.fromisoformat(b["last_checked_at"]),
                review_due_at=_parse_date(b.get("review_due_at")),
                is_sample=b.get("is_sample", True),
            )
            db.add(existing)
            db.flush()
        bank_map[b["slug"]] = existing

    # 4. Services + translations
    service_map: dict[str, Service] = {}
    for svc in payload["services"]:
        existing = db.execute(
            select(Service).where(Service.slug == svc["slug"])
        ).scalar_one_or_none()
        if existing is None:
            existing = Service(
                slug=svc["slug"],
                icon_key=svc["icon_key"],
                display_order=svc["display_order"],
                is_primary_tile=svc["is_primary_tile"],
                is_available_phase1=svc["is_available_phase1"],
                status=ContentStatus.VERIFIED.value,
                is_sample=svc.get("is_sample", True),
            )
            db.add(existing)
            db.flush()
        service_map[svc["slug"]] = existing
        for lang_code, fields in svc["translations"].items():
            for fname, text in fields.items():
                _upsert_translation(
                    db,
                    entity_type="service",
                    entity_id=existing.id,
                    field_name=fname,
                    language_code=lang_code,
                    text=text,
                )

    # 5. Documents + translations
    doc_map: dict[str, Document] = {}
    for doc in payload["documents"]:
        src = source_map[doc["source_key"]]
        existing = db.execute(
            select(Document).where(Document.slug == doc["slug"])
        ).scalar_one_or_none()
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

    # 6. Glossary terms + translations
    for term in payload["glossary_terms"]:
        src = source_map[term["source_key"]]
        existing = db.execute(
            select(GlossaryTerm).where(GlossaryTerm.slug == term["slug"])
        ).scalar_one_or_none()
        if existing is None:
            existing = GlossaryTerm(
                slug=term["slug"],
                service_id=service_map[term["service_slug"]].id if term.get("service_slug") else None,
                source_id=src.id,
                status=ContentStatus.VERIFIED.value,
                last_checked_at=src.last_checked_at,
                is_sample=term.get("is_sample", True),
            )
            db.add(existing)
            db.flush()
        for lang_code, fields in term["translations"].items():
            for fname, text in fields.items():
                _upsert_translation(
                    db,
                    entity_type="glossary_term",
                    entity_id=existing.id,
                    field_name=fname,
                    language_code=lang_code,
                    text=text,
                )

    # 7. Procedures, documents link, steps + translations
    for proc_data in payload["procedures"]:
        svc = service_map[proc_data["service_slug"]]
        bank = bank_map[proc_data["bank_slug"]] if proc_data.get("bank_slug") else None
        src = source_map[proc_data["source_key"]]

        stmt = select(Procedure).where(
            Procedure.service_id == svc.id,
            Procedure.customer_type == proc_data["customer_type"],
            Procedure.version == proc_data["version"],
        )
        stmt = stmt.where(Procedure.bank_id.is_(None)) if bank is None else stmt.where(Procedure.bank_id == bank.id)
        existing_proc = db.execute(stmt).scalar_one_or_none()
        if existing_proc is not None:
            continue

        proc = Procedure(
            service_id=svc.id,
            bank_id=bank.id if bank else None,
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

    db.commit()


def main() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_database(db)
    print("Phase 1 SAMPLE seed completed successfully.")


if __name__ == "__main__":
    main()
