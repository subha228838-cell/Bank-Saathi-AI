from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Bank, Branch


def test_hindi_language_and_services_fr5(client: TestClient) -> None:
    langs = [item["code"] for item in client.get("/api/v1/languages").json()]
    assert {"ta", "en", "hi"}.issubset(set(langs))

    res_hi = client.get("/api/v1/services?lang=hi")
    assert res_hi.status_code == 200
    assert len(res_hi.json()) == 6
    assert "खाता" in res_hi.json()[0]["name"]

    proc_hi = client.get("/api/v1/procedures/account-opening?lang=hi")
    assert proc_hi.status_code == 200
    assert "बचत खाता" in proc_hi.json()["title"]

    chat_hi = client.post("/api/v1/chat", json={"message": "KYC", "language_code": "hi"})
    assert chat_hi.status_code == 200
    assert chat_hi.json()["status"] == "answered"
    assert chat_hi.json()["citation"] is not None


def test_verified_branch_counter_numbers_br5(client: TestClient, db_session: Session) -> None:
    bank_a = db_session.execute(
        select(Bank).where(Bank.slug == "sample-public-bank-a")
    ).scalar_one()
    branches = client.get(f"/api/v1/banks/{bank_a.id}/branches").json()
    assert len(branches) >= 1
    branch_id = branches[0]["id"]

    # With verified branch_id -> shows verified branch counter label
    res_branch = client.get(
        f"/api/v1/procedures/account-opening?bank_id={bank_a.id}&branch_id={branch_id}&lang=en"
    )
    assert res_branch.status_code == 200
    counters = [s["counter_label"] for s in res_branch.json()["steps"]]
    assert any("Counter 3" in c for c in counters)

    # Without branch_id -> NEVER guesses counter numbers (defaults to enquiry desk)
    res_no_branch = client.get(f"/api/v1/procedures/account-opening?bank_id={bank_a.id}&lang=en")
    assert res_no_branch.status_code == 200
    assert all(
        s["counter_label"] == "Ask at the enquiry desk"
        for s in res_no_branch.json()["steps"]
    )


def test_render_database_url_normalization() -> None:
    from app.core.config import Settings

    s1 = Settings(database_url="postgres://user:pass@host:5432/db")
    assert s1.database_url == "postgresql+psycopg://user:pass@host:5432/db"

    s2 = Settings(database_url="postgresql://user:pass@host:5432/db")
    assert s2.database_url == "postgresql+psycopg://user:pass@host:5432/db"
