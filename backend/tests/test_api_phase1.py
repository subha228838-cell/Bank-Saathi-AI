from fastapi.testclient import TestClient


def test_health_endpoint(client: TestClient) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["database"] == "ok"
    assert data["phase"] == "phase-2"


def test_languages_include_tamil_and_english_fr1(client: TestClient) -> None:
    res = client.get("/api/v1/languages")
    assert res.status_code == 200
    codes = [item["code"] for item in res.json()]
    assert "ta" in codes
    assert "en" in codes


def test_services_max_six_primary_tiles_and_all_have_guides_nfr7(client: TestClient) -> None:
    res_en = client.get("/api/v1/services?lang=en")
    assert res_en.status_code == 200
    primary = [s for s in res_en.json() if s["is_primary_tile"]]
    assert len(primary) == 6
    assert all(s["has_guide"] is True for s in primary)

    res_ta = client.get("/api/v1/services?lang=ta")
    assert res_ta.status_code == 200
    names_ta = {s["slug"]: s["name"] for s in res_ta.json()}
    assert "கணக்கு" in names_ta["account-opening"]


def test_banks_search_and_verified_flag(client: TestClient) -> None:
    res = client.get("/api/v1/banks")
    assert res.status_code == 200
    banks = {b["slug"]: b for b in res.json()}
    assert banks["sample-public-bank-a"]["has_verified_procedures"] is True
    assert banks["sample-rural-bank-c"]["has_verified_procedures"] is False
    # Verify no logo field is ever exposed (Sec 2.7)
    assert "logo_url" not in banks["sample-public-bank-a"]

    res_search = client.get("/api/v1/banks?q=rural")
    assert res_search.status_code == 200
    assert len(res_search.json()) == 1
    assert res_search.json()[0]["slug"] == "sample-rural-bank-c"


def test_procedure_common_and_tamil_tc1_tc2_tc4(client: TestClient) -> None:
    res_en = client.get("/api/v1/procedures/account-opening?lang=en")
    assert res_en.status_code == 200
    data = res_en.json()
    assert data["is_common"] is True
    assert data["source"]["title"]
    assert data["last_checked_at"]
    assert data["total_documents"] >= 3
    assert data["total_steps"] >= 4
    assert data["has_form_guide"] is True
    # Counter label defaults to enquiry desk (BR-5, TC-5)
    assert all(s["counter_label"] == "Ask at the enquiry desk" for s in data["steps"])
    # Missing document recovery & alternatives (TC-4)
    photo_id = next(d for d in data["documents"] if d["slug"] == "photo-id-proof")
    assert photo_id["missing_advice"]
    assert photo_id["alternative_name"]

    res_ta = client.get("/api/v1/procedures/kyc-update?lang=ta")
    assert res_ta.status_code == 200
    ta = res_ta.json()
    assert "KYC" in ta["title"]
    assert "விசாரணை மையத்தில் கேட்கவும்" == ta["steps"][0]["counter_label"]


def test_procedure_unverified_bank_notice_tc3(client: TestClient) -> None:
    banks = {b["slug"]: b["id"] for b in client.get("/api/v1/banks").json()}
    res = client.get(
        f"/api/v1/procedures/account-opening?bank_id={banks['sample-rural-bank-c']}&lang=en"
    )
    assert res.status_code == 200
    data = res.json()
    assert data["is_common"] is True
    assert data["fallback_reason"] == "no_verified_bank_details"
    assert "not available yet" in data["notice_text"]


def test_phase3_chat_live_and_phase2_admin_protected(client: TestClient) -> None:
    chat_res = client.post("/api/v1/chat", json={"message": "hi", "language_code": "en"})
    assert chat_res.status_code == 200
    assert chat_res.json()["status"] == "clarify"
    # Admin endpoint strictly requires auth (401 without token)
    assert client.post("/api/v1/admin/content", json={}).status_code == 401
