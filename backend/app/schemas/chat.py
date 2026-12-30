from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=600)
    language_code: Literal["en", "ta", "hi"] = "en"
    bank_id: str | None = Field(default=None, max_length=64)
    service_slug: str | None = Field(default=None, max_length=100)
    from_voice: bool = False


class ChatCitation(BaseModel):
    source_id: str
    title: str
    publisher: str
    url: str
    last_checked_at: date
    is_sample: bool


class ChatActionLink(BaseModel):
    label: str
    href: str


class ChatResponse(BaseModel):
    answer: str
    next_step: str
    status: Literal[
        "answered",
        "unavailable",
        "clarify",
        "refused_secret",
        "refused_transaction",
        "counter_unknown",
    ]
    language_code: Literal["en", "ta", "hi"]
    is_common: bool = True
    is_sample: bool = True
    had_redacted_secrets: bool = False
    warning: str | None = None
    clarifying_options: list[str] = Field(default_factory=list)
    citation: ChatCitation | None = None
    action_link: ChatActionLink | None = None
    external_service_notice: str
    provider_mode: str
