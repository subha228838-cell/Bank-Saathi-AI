from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class SourceSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    url: str
    publisher: str
    source_type: str
    last_checked_at: date
    is_sample: bool


class LanguageOut(BaseModel):
    code: str
    name_native: str
    name_english: str
    direction: str
    audio_label_url: str | None = None
    display_order: int


class ServiceOut(BaseModel):
    id: str
    slug: str
    icon_key: str
    display_order: int
    is_primary_tile: bool
    is_available_phase1: bool
    has_guide: bool = False
    name: str
    short_description: str
    is_sample: bool


class BranchOut(BaseModel):
    id: str
    bank_id: str
    name: str
    city: str | None = None
    address: str | None = None
    ifsc_code: str | None = None
    counter_details: dict[str, str] | None = None
    last_checked_at: date
    is_sample: bool


class BankOut(BaseModel):
    id: str
    slug: str
    name: str
    official_website: str
    status: str
    has_verified_procedures: bool
    last_checked_at: date
    is_sample: bool


class StepOut(BaseModel):
    id: str
    step_order: int
    stage: str
    title: str
    instruction: str
    recovery_advice: str | None = None
    counter_label: str  # Verified counter label OR "Ask at the enquiry desk" (BR-5)


class ChecklistDocumentOut(BaseModel):
    id: str
    slug: str
    icon_key: str
    image_url: str | None = None
    name: str
    explanation: str
    is_required: bool
    copies_needed: int
    missing_advice: str
    alternative_name: str | None = None
    alternative_explanation: str | None = None


class GlossaryTermOut(BaseModel):
    slug: str
    term: str
    plain_explanation: str


class ProcedureDetailOut(BaseModel):
    id: str
    service_slug: str
    service_name: str
    service_purpose: str
    bank_id: str | None = None
    bank_name: str | None = None
    branch_id: str | None = None
    branch_name: str | None = None
    customer_type: str
    version: int
    status: str
    is_common: bool
    fallback_reason: Literal["bank_not_selected", "no_verified_bank_details"] | None = None
    notice_text: str | None = None
    is_sample: bool
    title: str
    summary: str
    questions_to_ask: list[str] = Field(default_factory=list)
    total_steps: int
    total_documents: int
    has_form_guide: bool = False
    last_checked_at: date
    source: SourceSummary
    steps: list[StepOut]
    documents: list[ChecklistDocumentOut]
    glossary: list[GlossaryTermOut]
    conditions: dict[str, Any] | None = None


class FormFieldOut(BaseModel):
    id: str
    field_order: int
    field_key: str
    label: str
    explanation: str
    example_value: str  # Clearly fictional SAMPLE example only (FR-29)
    paper_box_label: str
    confirm_with_staff: bool
    box_position_json: dict[str, Any] | None = None


class FormDetailOut(BaseModel):
    id: str
    slug: str
    service_slug: str
    title: str
    subtitle: str
    bank_id: str | None = None
    is_common: bool
    notice_text: str | None = None
    version: int
    status: str
    is_sample: bool
    last_checked_at: date
    source: SourceSummary
    fields: list[FormFieldOut]


class StaffPhraseOut(BaseModel):
    id: str
    slug: str
    phrase: str
    simple_meaning: str
    next_step: str
    is_sample: bool


class StaffCardOut(BaseModel):
    service_slug: str
    bank_name: str | None = None
    request_en: str
    request_ta: str
    short_label_en: str
    short_label_ta: str
    counter_label: str
    is_sample: bool


class FeedbackCreate(BaseModel):
    entity_type: str | None = Field(default=None, max_length=64)
    entity_id: str | None = Field(default=None, max_length=64)
    language_code: str = Field(default="en", max_length=16)
    feedback_type: Literal["wrong_info", "outdated", "translation", "other"] = "wrong_info"
    message: str = Field(..., min_length=5, max_length=1000)


class FeedbackOut(BaseModel):
    id: str
    status: str
    had_redacted_secrets: bool
    warning: str | None = None
    created_at: datetime


class HealthOut(BaseModel):
    status: str
    environment: str
    database: str
    phase: str = "phase-2"
