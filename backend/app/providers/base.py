"""Replaceable provider protocols (SRS NFR-16).

Concrete adapters for Gemini / OpenAI / Local LLM, Bhashini / Browser Speech,
and Translation plug into these interfaces in Phase 3 without changing routers.
"""

from typing import Protocol


class LLMProvider(Protocol):
    def generate_grounded_answer(
        self, *, question: str, context_chunks: list[str], language_code: str
    ) -> str: ...


class EmbeddingProvider(Protocol):
    def embed_texts(self, texts: list[str]) -> list[list[float]]: ...


class STTProvider(Protocol):
    def transcribe(self, *, audio_bytes: bytes, language_code: str) -> str: ...


class TTSProvider(Protocol):
    def synthesize(self, *, text: str, language_code: str, speed: float = 1.0) -> bytes: ...


class TranslationProvider(Protocol):
    def translate_draft(self, *, text: str, source_lang: str, target_lang: str) -> str: ...
