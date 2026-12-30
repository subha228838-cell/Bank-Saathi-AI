"""Security & privacy helpers (BR-7, DR-4, SEC-6).

Masks OTPs, PINs, CVVs, passwords, Aadhaar-like numbers, card numbers, and
account-like digit sequences BEFORE any logging, storage, or AI processing.
Fixed in Phase 2 review: Unicode-safe boundaries for Tamil secret terms.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# English + Tamil secret keywords followed by secret values.
# Uses whitespace/start/punctuation boundaries instead of \b so Tamil combining marks match reliably.
_SECRET_KEYWORD_PATTERN = re.compile(
    r"(?i)(?:^|(?<=[\s,.;:!?()]))("
    r"otp|pin|cvv|cvc|mpin|tpin|password|passcode|secret|pwd|atm\s*pin|upi\s*pin"
    r"|கடவுச்சொல்|பின்|ஓடிபி"
    r")(\s*(?:is|=|:|-|number|no\.?)?\s*)([A-Za-z0-9@#\$%&*!_.-]{3,32})",
)

# Card / Aadhaar / long account numbers (9 to 19 digits, allowing spaces or dashes)
_LONG_DIGIT_PATTERN = re.compile(r"(?<!\d)(?:\d[\s-]?){9,19}(?!\d)")

# Standalone 4-6 digit code when user explicitly shares "my code is 1234" or "code: 123456"
_LABELED_CODE_PATTERN = re.compile(r"(?i)\b(code|token|number)\b(\s*(?:is|=|:|-)?\s*)(\d{4,6})\b")


@dataclass(frozen=True)
class MaskResult:
    masked_text: str
    had_sensitive_data: bool
    redacted_categories: tuple[str, ...]


def mask_sensitive_text(text: str) -> MaskResult:
    """Redact secrets and account-like digit sequences from free text."""
    if not text:
        return MaskResult(masked_text="", had_sensitive_data=False, redacted_categories=())

    categories: list[str] = []
    masked = text

    def _replace_keyword(match: re.Match[str]) -> str:
        label, sep, _val = match.group(1), match.group(2), match.group(3)
        cat = label.upper().replace(" ", "_")
        if cat not in categories:
            categories.append(cat)
        return f"{label}{sep}[REDACTED]"

    masked = _SECRET_KEYWORD_PATTERN.sub(_replace_keyword, masked)

    def _replace_labeled_code(match: re.Match[str]) -> str:
        label, sep, _val = match.group(1), match.group(2), match.group(3)
        if "CODE" not in categories:
            categories.append("CODE")
        return f"{label}{sep}[REDACTED]"

    masked = _LABELED_CODE_PATTERN.sub(_replace_labeled_code, masked)

    def _replace_long_digits(match: re.Match[str]) -> str:
        digits_only = re.sub(r"\D", "", match.group(0))
        if len(digits_only) < 9:
            return match.group(0)
        if "ACCOUNT_OR_ID_NUMBER" not in categories:
            categories.append("ACCOUNT_OR_ID_NUMBER")
        return "[REDACTED_NUMBER]"

    masked = _LONG_DIGIT_PATTERN.sub(_replace_long_digits, masked)

    return MaskResult(
        masked_text=masked,
        had_sensitive_data=bool(categories),
        redacted_categories=tuple(categories),
    )


def has_transaction_intent(text: str) -> bool:
    """Detect requests asking Bank Saathi AI to execute financial transactions (BR-8, TC-10).

    Supports both English and Tamil queries.
    """
    if not text:
        return False
    pattern = re.compile(
        r"(?i)\b(send\s+money|transfer\s+money|transfer\s+₹?\d|pay\s+₹?\d|make\s+a\s+payment|"
        r"withdraw\s+now|deposit\s+for\s+me|check\s+my\s+balance|my\s+account\s+balance|"
        r"login\s+to\s+my\s+account|approve\s+my\s+loan|block\s+my\s+card\s+now)\b"
    )
    if pattern.search(text):
        return True
    tamil_markers = (
        "பணம் அனுப்பு",
        "பணம் அனுப்ப",
        "இருப்பு சரிபார்",
        "கணக்கில் உள்நுழை",
        "கடன் அனுமதி",
        "கட்டணம் செலுத்து",
    )
    return any(marker in text for marker in tamil_markers)
