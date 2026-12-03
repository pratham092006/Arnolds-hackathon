"""Citizen sign-in (dev mode) and the supervisor's officer list for reassignment."""

from app.config import settings
from tests.conftest import as_user, file_complaint


def test_citizen_login_creates_then_reuses_account(client, world):
    body = {"phone": "+91 9000011111".replace(" ", ""), "name": "Asha", "preferred_language": "hi"}
    first = client.post("/auth/citizen", json=body)
    assert first.status_code == 200, first.text
    again = client.post("/auth/citizen", json={**body, "name": "Someone else"}).json()
    assert again["id"] == first.json()["id"]
    assert again["role"] == "citizen" and again["name"] == "Asha"
    # The id works as the dev-mode login header.
    me = client.get("/me", headers={"X-Demo-User": str(again["id"])}).json()
    assert me["phone_masked"] == "90XXXXXX11"


def test_citizen_login_never_returns_staff_account(client, world, db):
    world["io"].phone = "9111122222"
    db.commit()
    r = client.post("/auth/citizen", json={"phone": "9111122222", "name": "Fake"})
    assert r.status_code == 409


def test_citizen_login_requires_token_when_jwt_configured(client, world, monkeypatch):
    monkeypatch.setattr(settings, "supabase_jwt_secret", "x" * 32)
    r = client.post("/auth/citizen", json={"phone": "9000011111", "name": "Asha"})
    assert r.status_code == 401


def test_officer_list_scoped_to_area_and_least_loaded_first(client, world, db):
    file_complaint(db, world, amount=0)  # goes to SI Patil
    r = client.get("/officer/officers", headers=as_user(world["sho"]))
    assert r.status_code == 200, r.text
    names = [o["name"] for o in r.json()]
    assert names == ["SI Kale", "SI Patil"]
    assert r.json()[1]["open_cases"] == 1
    # Mumbai's DCP sees no Nashik officers; IOs can't list at all.
    assert client.get("/officer/officers", headers=as_user(world["sp_other"])).json() == []
    assert client.get("/officer/officers", headers=as_user(world["io"])).status_code == 403
