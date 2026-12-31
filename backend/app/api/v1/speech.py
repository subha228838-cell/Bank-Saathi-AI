"""Replaceable Text-to-Speech endpoint (FR-2, FR-48, NFR-16).

Generates MP3 audio on-demand for English (en), Tamil (ta), and Hindi (hi)
when the user's browser lacks native OS voices for Tamil or Hindi.
No audio is stored on disk or database (PRV-2).
"""

from __future__ import annotations

import io
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from gtts import gTTS
from pydantic import BaseModel, Field

from app.core.auth import client_ip_from_request, rate_limiter
from app.core.security import mask_sensitive_text

router = APIRouter(prefix="/speech", tags=["speech"])


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)
    language_code: Literal["en", "ta", "hi"] = "en"


@router.post("/tts")
def synthesize_tts(payload: TTSRequest, request: Request) -> StreamingResponse:
    """Synthesize spoken audio in en, ta, or hi without storing any audio."""
    ip = client_ip_from_request(request)
    rate_limiter.check(f"tts:{ip}", max_requests=60, window_seconds=60)

    safe_text = mask_sensitive_text(payload.text).masked_text.strip()
    if not safe_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Text is empty.",
        )

    try:
        buf = io.BytesIO()
        gTTS(text=safe_text, lang=payload.language_code).write_to_fp(buf)
        buf.seek(0)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Speech synthesis service is temporarily unavailable.",
        ) from exc

    return StreamingResponse(
        buf,
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )
