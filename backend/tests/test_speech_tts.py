from fastapi.testclient import TestClient

import app.api.v1.speech as speech_module


def test_tts_endpoint_en_ta_hi(client: TestClient, monkeypatch) -> None:
    calls: list[tuple[str, str]] = []

    class FakeGTTS:
        def __init__(self, *, text: str, lang: str) -> None:
            calls.append((lang, text))

        def write_to_fp(self, fp) -> None:
            fp.write(b"ID3" + b"\x00" * 600)

    monkeypatch.setattr(speech_module, "gTTS", FakeGTTS)

    for lang, text in [
        ("en", "Continue in English"),
        ("ta", "தமிழில் தொடரவும்"),
        ("hi", "हिन्दी में जारी रखें"),
    ]:
        res = client.post(
            "/api/v1/speech/tts",
            json={"text": text, "language_code": lang},
        )
        assert res.status_code == 200
        assert res.headers["content-type"].startswith("audio/mpeg")
        assert len(res.content) > 500

    assert [c[0] for c in calls] == ["en", "ta", "hi"]


def test_tts_endpoint_handles_provider_failure_gracefully(client: TestClient, monkeypatch) -> None:
    class FailingGTTS:
        def __init__(self, *, text: str, lang: str) -> None:
            pass

        def write_to_fp(self, fp) -> None:
            raise RuntimeError("Upstream TTS unreachable")

    monkeypatch.setattr(speech_module, "gTTS", FailingGTTS)

    res = client.post(
        "/api/v1/speech/tts",
        json={"text": "Hello", "language_code": "en"},
    )
    assert res.status_code == 503
