from datetime import date, datetime
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_http_url(value: str | None) -> str | None:
    if value is None or value == "":
        return None
    parsed = urlparse(value.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must start with http:// or https://")
    return value.strip()

RoleLiteral = Literal["editor", "reviewer", "language_reviewer", "admin"]
ContentStatusLiteral = Literal[
    "draft", "approved", "translation_approved", "verified", "expired"
]
EntityTypeLiteral = Literal["bank", "service", "procedure", "document", "form", "staff_phrase"]


class AdminLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)


class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: str
    role: RoleLiteral
    mfa_enabled: bool
    is_active: bool
    created_at: datetime


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: AdminUserOut


class AdminUserCreate(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    name: str = Field(..., min_length=2, max_length=200)
    role: RoleLiteral
    password: str = Field(..., min_length=10, max_length=128)


class AdminOverviewOut(BaseModel):
    counts_by_status: dict[str, int]
    due_for_review_count: int
    open_feedback_count: int
    total_audit_logs: int
    role: str


class AdminSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    url: str
    publisher: str
    source_type: str
    last_checked_at: date
    review_due_at: date | None = None
    is_sample: bool


class AdminContentItemOut(BaseModel):
    id: str
    entity_type: EntityTypeLiteral
    slug_or_key: str
    title_en: str
    title_ta: str
    status: str
    version: int | None = None
    source_id: str | None = None
    source_title: str | None = None
    last_checked_at: date | None = None
    review_due_at: date | None = None
    is_sample: bool
    extra: dict[str, Any] = Field(default_factory=dict)


class AdminContentCreate(BaseModel):
    entity_type: EntityTypeLiteral
    slug: str = Field(..., min_length=2, max_length=100, pattern=r"^[a-z0-9-]+$")
    title_en: str = Field(..., min_length=2, max_length=255)
    title_ta: str = Field(..., min_length=1, max_length=255)
    description_en: str = Field(default="", max_length=2000)
    description_ta: str = Field(default="", max_length=2000)
    source_id: str = Field(..., min_length=1, max_length=64)
    official_website: str | None = Field(default=None, max_length=500)
    service_slug: str | None = Field(default=None, max_length=100)
    bank_id: str | None = Field(default=None, max_length=64)
    icon_key: str = Field(default="landmark", max_length=64)
    last_checked_at: date
    review_due_at: date | None = None
    is_sample: bool = True
    # Explicitly ignored if caller attempts to self-publish (TC-13)
    requested_status: str | None = None

    @field_validator("official_website")
    @classmethod
    def _check_website(cls, value: str | None) -> str | None:
        return _validate_http_url(value)


class AdminContentUpdate(BaseModel):
    title_en: str | None = Field(default=None, min_length=2, max_length=255)
    title_ta: str | None = Field(default=None, min_length=1, max_length=255)
    description_en: str | None = Field(default=None, max_length=2000)
    description_ta: str | None = Field(default=None, max_length=2000)
    source_id: str | None = Field(default=None, max_length=64)
    official_website: str | None = Field(default=None, max_length=500)
    last_checked_at: date | None = None
    review_due_at: date | None = None

    @field_validator("official_website")
    @classmethod
    def _check_update_website(cls, value: str | None) -> str | None:
        return _validate_http_url(value)


class AdminTransitionRequest(BaseModel):
    target_status: ContentStatusLiteral
    note: str | None = Field(default=None, max_length=500)


class AdminFeedbackItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str | None
    entity_id: str | None
    language_code: str
    feedback_type: str
    message: str
    had_redacted_secrets: bool
    status: str
    created_at: datetime


class AdminFeedbackUpdate(BaseModel):
    status: Literal["open", "reviewed", "resolved"]


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str | None
    user_name: str | None = None
    action: str
    entity_type: str
    entity_id: str
    diff_json: dict[str, Any] | None = None
    created_at: datetime


class ContentVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entity_type: str
    entity_id: str
    version: int
    snapshot_json: dict[str, Any]
    created_by: str | None
    created_at: datetime
