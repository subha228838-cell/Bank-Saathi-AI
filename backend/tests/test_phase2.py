from datetime import date

from fastapi.testclient import TestClient

from app.core.security import mask_sensitive_text
from tests.conftest import TEST_PASSWORDS


def _login(client: TestClient, email: str, password: str) -> str:
    res = client.post("/api/v1/admin/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_all_six_services_have_verified_guides_en_and_ta(client: TestClient) -> None:
    slugs = [
        "account-opening",
        "deposit-withdraw",
        "kyc-update",
        "passbook",
        "atm-card",
        "loans-other",
    ]
    for slug in slugs:
        for lang in ("en", "ta"):
            res = client.get(f"/api/v1/procedures/{slug}?lang={lang}")
            assert res.status_code == 200, f"Failed for {slug} ({lang})"
            data = res.json()
            assert data["total_steps"] >= 3
            assert data["total_documents"] >= 2
            assert data["source"]["title"]
            assert data["last_checked_at"]


def test_form_guide_endpoint_wf06(client: TestClient) -> None:
    for slug in ("account-opening", "deposit-withdraw", "kyc-update", "atm-card"):
        res_en = client.get(f"/api/v1/forms/{slug}?lang=en")
        assert res_en.status_code == 200
        data = res_en.json()
        assert data["is_common"] is True
        assert data["is_sample"] is True
        assert len(data["fields"]) >= 3
        assert data["source"]["title"]

        res_ta = client.get(f"/api/v1/forms/{slug}?lang=ta")
        assert res_ta.status_code == 200
        assert res_ta.json()["fields"][0]["label"]


def test_staff_card_bilingual_wf09(client: TestClient) -> None:
    res = client.get("/api/v1/procedures/account-opening/staff-card?lang=en")
    assert res.status_code == 200
    data = res.json()
    assert "Savings Account" in data["request_en"]
    assert "சேமிப்புக் கணக்கு" in data["request_ta"]
    assert data["counter_label"] == "Ask at the enquiry desk"


def test_staff_phrases_search_wf10(client: TestClient) -> None:
    res = client.get("/api/v1/staff-phrases?lang=en")
    assert res.status_code == 200
    assert len(res.json()) >= 6

    res_filter = client.get("/api/v1/staff-phrases?q=token&lang=ta")
    assert res_filter.status_code == 200
    assert len(res_filter.json()) == 1
    assert "டோக்கன்" in res_filter.json()[0]["phrase"]


def test_tamil_secret_masking_bugfix() -> None:
    for raw, secret in [
        ("என் ஓடிபி 482910", "482910"),
        ("கடவுச்சொல் mySecret99", "mySecret99"),
        ("பின் 4321", "4321"),
    ]:
        res = mask_sensitive_text(raw)
        assert res.had_sensitive_data is True, f"Failed to detect secret in: {raw}"
        assert secret not in res.masked_text
        assert "[REDACTED]" in res.masked_text


def test_admin_auth_rejects_bad_password_and_rate_limits(client: TestClient) -> None:
    for _ in range(10):
        res = client.post(
            "/api/v1/admin/auth/login",
            json={"email": "admin@banksaathi.local", "password": "wrong-password"},
        )
        assert res.status_code == 401
        assert "Invalid email or password" in res.json()["detail"]

    # 11th attempt within window must be rate limited (SEC-5)
    blocked = client.post(
        "/api/v1/admin/auth/login",
        json={"email": "admin@banksaathi.local", "password": "wrong-password"},
    )
    assert blocked.status_code == 429


def test_full_rbac_workflow_and_tc13_editor_blocked(client: TestClient) -> None:
    editor_tok = _login(client, "editor@banksaathi.local", TEST_PASSWORDS["editor"])
    reviewer_tok = _login(client, "reviewer@banksaathi.local", TEST_PASSWORDS["reviewer"])
    lang_tok = _login(client, "lang@banksaathi.local", TEST_PASSWORDS["language_reviewer"])
    admin_tok = _login(client, "admin@banksaathi.local", TEST_PASSWORDS["admin"])

    sources = client.get("/api/v1/admin/sources", headers=_auth_header(editor_tok)).json()
    source_id = sources[0]["id"]

    # 1. Editor creates a bank trying to sneak requested_status="verified" -> MUST stay "draft"
    create_res = client.post(
        "/api/v1/admin/content",
        headers=_auth_header(editor_tok),
        json={
            "entity_type": "bank",
            "slug": "sample-test-bank-z",
            "title_en": "Sample Test Bank Z",
            "title_ta": "மாதிரி வங்கி Z",
            "source_id": source_id,
            "last_checked_at": date.today().isoformat(),
            "requested_status": "verified",
            "is_sample": True,
        },
    )
    assert create_res.status_code == 201, create_res.text
    item = create_res.json()
    assert item["status"] == "draft"
    bank_id = item["id"]

    # Draft bank must NOT appear publicly (BR-4)
    public_banks = [b["slug"] for b in client.get("/api/v1/banks").json()]
    assert "sample-test-bank-z" not in public_banks

    # 2. TC-13: Editor attempting to publish/approve MUST be blocked with 403
    for attempt in ("approved", "translation_approved", "verified", "expired"):
        blk = client.post(
            f"/api/v1/admin/content/bank/{bank_id}/transition",
            headers=_auth_header(editor_tok),
            json={"target_status": attempt},
        )
        assert blk.status_code == 403

    # 3. Reviewer cannot skip language reviewer step
    skip = client.post(
        f"/api/v1/admin/content/bank/{bank_id}/transition",
        headers=_auth_header(reviewer_tok),
        json={"target_status": "verified"},
    )
    assert skip.status_code == 403

    # 4. Valid workflow: draft -> approved (reviewer)
    r1 = client.post(
        f"/api/v1/admin/content/bank/{bank_id}/transition",
        headers=_auth_header(reviewer_tok),
        json={"target_status": "approved", "note": "Matches official source"},
    )
    assert r1.status_code == 200 and r1.json()["status"] == "approved"

    # 5. approved -> translation_approved (language_reviewer)
    r2 = client.post(
        f"/api/v1/admin/content/bank/{bank_id}/transition",
        headers=_auth_header(lang_tok),
        json={"target_status": "translation_approved", "note": "Tamil checked"},
    )
    assert r2.status_code == 200 and r2.json()["status"] == "translation_approved"

    # 6. translation_approved -> verified (reviewer) -> NOW visible publicly!
    r3 = client.post(
        f"/api/v1/admin/content/bank/{bank_id}/transition",
        headers=_auth_header(reviewer_tok),
        json={"target_status": "verified"},
    )
    assert r3.status_code == 200 and r3.json()["status"] == "verified"
    public_banks_after = [b["slug"] for b in client.get("/api/v1/banks").json()]
    assert "sample-test-bank-z" in public_banks_after

    # 7. verified -> expired (reviewer) -> immediately removed from public API (TC-12)
    r4 = client.post(
        f"/api/v1/admin/content/bank/{bank_id}/transition",
        headers=_auth_header(reviewer_tok),
        json={"target_status": "expired"},
    )
    assert r4.status_code == 200 and r4.json()["status"] == "expired"
    public_banks_expired = [b["slug"] for b in client.get("/api/v1/banks").json()]
    assert "sample-test-bank-z" not in public_banks_expired

    # 8. Audit logs record the full history (FR-69)
    logs = client.get("/api/v1/admin/audit-logs", headers=_auth_header(admin_tok)).json()
    actions = [lg["action"] for lg in logs if lg["entity_id"] == bank_id]
    assert "create_draft" in actions
    assert "transition_draft_to_approved" in actions
    assert "transition_approved_to_translation_approved" in actions
    assert "transition_translation_approved_to_verified" in actions
    assert "transition_verified_to_expired" in actions

    # 9. Non-admin blocked from user management; admin sees users without password_hash
    assert client.get("/api/v1/admin/users", headers=_auth_header(editor_tok)).status_code == 403
    users = client.get("/api/v1/admin/users", headers=_auth_header(admin_tok)).json()
    assert len(users) >= 4
    assert all("password_hash" not in u for u in users)

    # 10. Version history exists & restore returns record to draft AND preserves bank name (FR-70)
    versions = client.get(
        f"/api/v1/admin/versions/bank/{bank_id}", headers=_auth_header(editor_tok)
    ).json()
    assert len(versions) >= 1
    assert versions[0]["snapshot_json"]["title_en"] == "Sample Test Bank Z"

    edited = client.put(
        f"/api/v1/admin/content/bank/{bank_id}",
        headers=_auth_header(editor_tok),
        json={"title_en": "Sample Test Bank Z Edited"},
    )
    assert edited.status_code == 200 and edited.json()["title_en"] == "Sample Test Bank Z Edited"

    restored = client.post(
        f"/api/v1/admin/versions/{versions[0]['id']}/restore",
        headers=_auth_header(editor_tok),
    )
    assert restored.status_code == 200
    assert restored.json()["status"] == "draft"
    assert restored.json()["title_en"] == "Sample Test Bank Z"


def test_security_and_validation_review_fixes(client: TestClient) -> None:
    import pytest
    from app.core.config import Settings

    # 1. Production JWT secret validation fails fast
    with pytest.raises(ValueError, match="ADMIN_JWT_SECRET"):
        Settings(app_env="production", admin_jwt_secret="change-me-in-production-use-long-random-secret")

    # 2. javascript: URI rejected on bank website
    editor_tok = _login(client, "editor@banksaathi.local", TEST_PASSWORDS["editor"])
    source_id = client.get("/api/v1/admin/sources", headers=_auth_header(editor_tok)).json()[0]["id"]
    bad_url = client.post(
        "/api/v1/admin/content",
        headers=_auth_header(editor_tok),
        json={
            "entity_type": "bank",
            "slug": "bad-url-bank",
            "title_en": "Bad URL Bank",
            "title_ta": "வங்கி",
            "official_website": "javascript:alert(1)",
            "source_id": source_id,
            "last_checked_at": date.today().isoformat(),
        },
    )
    assert bad_url.status_code == 422

    # 3. Invalid bank_id on procedure returns 400 (not 500)
    bad_bank = client.post(
        "/api/v1/admin/content",
        headers=_auth_header(editor_tok),
        json={
            "entity_type": "procedure",
            "slug": "bad-bank-proc",
            "title_en": "Test Proc",
            "title_ta": "சோதனை",
            "service_slug": "account-opening",
            "bank_id": "non-existent-bank-id",
            "source_id": source_id,
            "last_checked_at": date.today().isoformat(),
        },
    )
    assert bad_bank.status_code == 400

    # 4. Overview status counts match total content items (includes services)
    ov = client.get("/api/v1/admin/overview", headers=_auth_header(editor_tok)).json()
    all_items = client.get("/api/v1/admin/content", headers=_auth_header(editor_tok)).json()
    assert sum(ov["counts_by_status"].values()) == len(all_items)

    # 5. Public feedback endpoint is rate limited (20/min)
    for _ in range(20):
        ok = client.post(
            "/api/v1/feedback",
            json={"language_code": "en", "feedback_type": "other", "message": "Checking guide text."},
        )
        assert ok.status_code == 201
    limited = client.post(
        "/api/v1/feedback",
        json={"language_code": "en", "feedback_type": "other", "message": "Too many reports."},
    )
    assert limited.status_code == 429
