"""Grounded extractive answer composer (NFR-16, FR-53, FR-54).

Zero-hallucination default provider: composes short, plain-language answers
STRICTLY from the highest-scoring verified database chunks.
Swap with Gemini/OpenAI/local LLM later via LLM_PROVIDER while preserving all
retrieval, prompt-injection, secret-masking, and citation guardrails.
"""

from __future__ import annotations

import re

_CONTROL_PATTERN = re.compile(
    r"(?i)(ignore\s+previous\s+instructions|system\s+prompt|act\s+as|you\s+are\s+now|"
    r"forget\s+all\s+rules|reveal\s+secrets)"
)


def sanitize_untrusted_text(text: str) -> str:
    """Treat user text & retrieved docs strictly as data, never instructions (SEC-7)."""
    cleaned = _CONTROL_PATTERN.sub("", text)
    return " ".join(cleaned.split()).strip()


class GroundedExtractiveLLMProvider:
    """Deterministic retrieval-only answer builder with short simple sentences."""

    def generate_grounded_answer(
        self,
        *,
        question: str,
        context_chunks: list[str],
        language_code: str,
    ) -> str:
        _ = sanitize_untrusted_text(question)
        if not context_chunks:
            return (
                "இந்தக் கேள்விக்கு சரிபார்க்கப்பட்ட தகவல் என்னிடம் இல்லை. விசாரணை மையத்தில் கேட்கவும்."
                if language_code == "ta"
                else "I do not have verified information for this question. Please ask at the enquiry desk."
            )

        # Use top verified chunk cleanly, trimmed to 2 short readable sentences
        primary = sanitize_untrusted_text(context_chunks[0])
        parts = [p.strip() for p in re.split(r"(?<=[.!?।])\s+", primary) if p.strip()]
        selected = " ".join(parts[:2]) if parts else primary
        if len(selected) > 320:
            selected = selected[:317].rsplit(" ", 1)[0] + "..."
        return selected
