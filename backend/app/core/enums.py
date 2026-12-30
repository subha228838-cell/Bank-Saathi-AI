from enum import Enum


class ContentStatus(str, Enum):
    """Content verification lifecycle (FR-67, Sec 6.3)."""

    DRAFT = "draft"
    APPROVED = "approved"  # Reviewer approved against source
    TRANSLATION_APPROVED = "translation_approved"  # Language reviewer approved
    VERIFIED = "verified"  # Published & visible to public users
    EXPIRED = "expired"  # Past review date; withdrawn from current facts


class UserRole(str, Enum):
    """Admin RBAC roles (SEC-3, Sec 6.3)."""

    EDITOR = "editor"
    REVIEWER = "reviewer"
    LANGUAGE_REVIEWER = "language_reviewer"
    ADMIN = "admin"


class StepStage(str, Enum):
    BEFORE_BANK = "before_bank"
    INSIDE_BANK = "inside_bank"
    FOLLOW_UP = "follow_up"


class SourceType(str, Enum):
    RBI = "rbi"
    OFFICIAL_BANK = "official_bank"
    VERIFIED_DOC = "verified_doc"


class FeedbackType(str, Enum):
    WRONG_INFO = "wrong_info"
    OUTDATED = "outdated"
    TRANSLATION = "translation"
    OTHER = "other"


class FeedbackStatus(str, Enum):
    OPEN = "open"
    REVIEWED = "reviewed"
    RESOLVED = "resolved"
