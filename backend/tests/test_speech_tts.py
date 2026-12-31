from fastapi.testclient import TestClient


def test_tts_endpoint_en_ta_hi(client: TestClient) -> None:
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
