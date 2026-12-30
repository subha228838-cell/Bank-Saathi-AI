"""SQLAlchemy 2.0 ORM models covering all SRS Section 6.1 entities.

Data integrity rules enforced by design:
- DR-1: Published factual records link to a non-null `sources.id`.
- DR-2: Records carry `status`, `version`, and `last_checked_at`.
- DR-3: Records past `review_due_at` are filtered out of public responses.
- DR-4: No account, card, Aadhaar, OTP, PIN, CVV, or password columns exist.
- DR-5: `is_sample` marks test/dev content so production excludes it.
- BR-5: Branch counter details only returned for verified branch records.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base, EmbeddingVector


def _new_uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Language(Base):
    __tablename__ = "languages"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    name_native: Mapped[str] = mapped_column(String(100), nullable=False)
    name_english: Mapped[str] = mapped_column(String(100), nullable=False)
    direction: Mapped[str] = mapped_column(String(3), nullable=False, default="ltr")
    audio_label_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Source(Base):
    __tablename__ = "sources"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    url: Mapped[str] = mapped_column(String(1000), nullable=False)
    publisher: Mapped[str] = mapped_column(String(255), nullable=False)
    source_type: Mapped[str] = mapped_column(String(40), nullable=False, default="rbi")
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    review_due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Bank(Base):
    """Banks directory — intentionally has NO logo column (SRS Sec 2.7)."""

    __tablename__ = "banks"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    official_website: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft", index=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    review_due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    source: Mapped[Source] = relationship("Source")
    branches: Mapped[list[Branch]] = relationship("Branch", back_populates="bank")


class Branch(Base):
    __tablename__ = "branches"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    bank_id: Mapped[str] = mapped_column(ForeignKey("banks.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    ifsc_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    counter_details: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    review_due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    bank: Mapped[Bank] = relationship("Bank", back_populates="branches")
    source: Mapped[Source] = relationship("Source")


class Service(Base):
    __tablename__ = "services"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    icon_key: Mapped[str] = mapped_column(String(64), nullable=False, default="landmark")
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_primary_tile: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_available_phase1: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    parent_service_id: Mapped[str | None] = mapped_column(
        ForeignKey("services.id"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="verified")
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Procedure(Base):
    __tablename__ = "procedures"
    __table_args__ = (
        Index("ix_procedures_lookup", "service_id", "bank_id", "customer_type", "status"),
    )

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    service_id: Mapped[str] = mapped_column(ForeignKey("services.id"), nullable=False)
    # NULL bank_id means common guidance applicable to all banks (BR-1, BR-2, BR-3)
    bank_id: Mapped[str | None] = mapped_column(ForeignKey("banks.id"), nullable=True)
    customer_type: Mapped[str] = mapped_column(String(64), nullable=False, default="general")
    conditions: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft", index=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    review_due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )

    service: Mapped[Service] = relationship("Service")
    bank: Mapped[Bank | None] = relationship("Bank")
    source: Mapped[Source] = relationship("Source")
    steps: Mapped[list[Step]] = relationship(
        "Step", back_populates="procedure", order_by="Step.step_order"
    )
    document_links: Mapped[list[ProcedureDocument]] = relationship(
        "ProcedureDocument",
        back_populates="procedure",
        order_by="ProcedureDocument.display_order",
    )


class Step(Base):
    __tablename__ = "steps"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    procedure_id: Mapped[str] = mapped_column(
        ForeignKey("procedures.id", ondelete="CASCADE"), nullable=False, index=True
    )
    step_order: Mapped[int] = mapped_column(Integer, nullable=False)
    stage: Mapped[str] = mapped_column(String(32), nullable=False, default="inside_bank")
    counter_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="verified")

    procedure: Mapped[Procedure] = relationship("Procedure", back_populates="steps")
    source: Mapped[Source] = relationship("Source")


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    icon_key: Mapped[str] = mapped_column(String(64), nullable=False, default="file-text")
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="verified")
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    source: Mapped[Source] = relationship("Source")


class ProcedureDocument(Base):
    __tablename__ = "procedure_documents"
    __table_args__ = (
        UniqueConstraint("procedure_id", "document_id", name="uq_procedure_document"),
    )

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    procedure_id: Mapped[str] = mapped_column(
        ForeignKey("procedures.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"), nullable=False)
    is_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    copies_needed: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    alternative_document_id: Mapped[str | None] = mapped_column(
        ForeignKey("documents.id"), nullable=True
    )
    display_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    procedure: Mapped[Procedure] = relationship("Procedure", back_populates="document_links")
    document: Mapped[Document] = relationship("Document", foreign_keys=[document_id])
    alternative_document: Mapped[Document | None] = relationship(
        "Document", foreign_keys=[alternative_document_id]
    )


class Form(Base):
    __tablename__ = "forms"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    service_id: Mapped[str] = mapped_column(ForeignKey("services.id"), nullable=False)
    bank_id: Mapped[str | None] = mapped_column(ForeignKey("banks.id"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    review_due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    fields: Mapped[list[FormField]] = relationship(
        "FormField", back_populates="form", order_by="FormField.field_order"
    )


class FormField(Base):
    """Fictional SAMPLE examples only (FR-29). Never stores user form entries (FR-30)."""

    __tablename__ = "form_fields"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    form_id: Mapped[str] = mapped_column(
        ForeignKey("forms.id", ondelete="CASCADE"), nullable=False
    )
    field_order: Mapped[int] = mapped_column(Integer, nullable=False)
    field_key: Mapped[str] = mapped_column(String(80), nullable=False)
    example_value: Mapped[str] = mapped_column(String(200), nullable=False)
    box_position_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    confirm_with_staff: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    form: Mapped[Form] = relationship("Form", back_populates="fields")


class Translation(Base):
    """Generic multilingual content table — add languages with zero code changes (FR-5)."""

    __tablename__ = "translations"
    __table_args__ = (
        UniqueConstraint(
            "entity_type",
            "entity_id",
            "field_name",
            "language_code",
            name="uq_translation_key",
        ),
        Index("ix_translations_lookup", "entity_type", "entity_id", "language_code"),
    )

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False)
    field_name: Mapped[str] = mapped_column(String(64), nullable=False)
    language_code: Mapped[str] = mapped_column(ForeignKey("languages.code"), nullable=False)
    translated_text: Mapped[str] = mapped_column(Text, nullable=False)
    is_machine_draft: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reviewer_id: Mapped[str | None] = mapped_column(ForeignKey("admin_users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="verified")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )


class GlossaryTerm(Base):
    __tablename__ = "glossary_terms"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    service_id: Mapped[str | None] = mapped_column(ForeignKey("services.id"), nullable=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="verified")
    last_checked_at: Mapped[date] = mapped_column(Date, nullable=False)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    source: Mapped[Source] = relationship("Source")


class StaffPhrase(Base):
    __tablename__ = "staff_phrases"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class ContentChunk(Base):
    """Verified-only pgvector RAG chunks (used in Phase 3 AI Chatbot)."""

    __tablename__ = "content_chunks"
    __table_args__ = (
        Index("ix_chunks_filter", "language_code", "bank_id", "service_id", "status"),
    )

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    bank_id: Mapped[str | None] = mapped_column(ForeignKey("banks.id"), nullable=True)
    service_id: Mapped[str | None] = mapped_column(ForeignKey("services.id"), nullable=True)
    language_code: Mapped[str] = mapped_column(ForeignKey("languages.code"), nullable=False)
    chunk_text: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float] | None] = mapped_column(EmbeddingVector(1536), nullable=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    review_due_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Feedback(Base):
    """User reports of wrong or outdated information (FR-63). Masked before insert."""

    __tablename__ = "feedback"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    entity_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    language_code: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    feedback_type: Mapped[str] = mapped_column(String(32), nullable=False, default="wrong_info")
    message: Mapped[str] = mapped_column(Text, nullable=False)
    had_redacted_secrets: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminUser(Base):
    """Admin/Editor/Reviewer/Language-Reviewer accounts (FR-64, SEC-2, SEC-3)."""

    __tablename__ = "admin_users"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="editor")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    mfa_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ContentVersion(Base):
    __tablename__ = "content_versions"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str] = mapped_column(GUID(), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    snapshot_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("admin_users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AuditLog(Base):
    """Immutable log of all content mutations (FR-69)."""

    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(GUID(), primary_key=True, default=_new_uuid)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("admin_users.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False)
    diff_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
