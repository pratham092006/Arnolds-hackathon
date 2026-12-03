"""Regression tests for fixes from the review of the Codex back-end tickets."""

import pytest
from fastapi import HTTPException

from app.config import settings
from app.models import Suspect
from app.rate_limit import SlidingWindow
from tests.conftest import as_user


def test_few_unverified_reports_are_only_suspicious(client, world, db):
    db.add(Suspect(type="upi", value="shopkeeper@okaxis", report_count=1))
    db.add(Suspect(type="upi", value="gang@ybl", report_count=3))
    db.commit()
    r = client.post("/checker/check", json={"text": "pay shopkeeper@okaxis"}).json()
    assert r["verdict"] == "suspicious"
    r = client.post("/checker/check", json={"text": "pay gang@ybl"}).json()
    assert r["verdict"] == "reported_scam"


def test_single_user_report_cannot_brand_identifier_a_scam(client, world):
    r = client.post("/checker/report", headers=as_user(world["citizen"]),
                    json={"type": "phone", "value": "9123456780"})
    assert r.status_code == 200, r.text
    r = client.post("/checker/check", json={"text": "call 9123456780"}).json()
    assert r["verdict"] == "suspicious"


def test_rate_limit_can_be_disabled(monkeypatch):
    window = SlidingWindow()
    window.check(("t", 1), 1, 60)
    with pytest.raises(HTTPException) as exc:
        window.check(("t", 1), 1, 60)
    assert exc.value.status_code == 429
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
    window.check(("t", 1), 1, 60)  # no error


def test_security_headers(client):
    r = client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "default-src 'none'" in r.headers["content-security-policy"]
    assert "content-security-policy" not in client.get("/docs").headers


def test_out_of_range_id_is_a_client_error(client, world):
    # Postgres raises "integer out of range" here (found by the ZAP scan); never a 500.
    r = client.get("/complaints/5402688950779375473", headers={"X-Demo-User": str(world["citizen"].id)})
    assert r.status_code in (404, 422)


@pytest.mark.parametrize("identifier", [0, -1, 2**31, 2**63, 10**30])
def test_invalid_database_ids_are_rejected_before_database_access(client, world, identifier):
    citizen = {"X-Demo-User": str(world["citizen"].id)}
    officer = {"X-Demo-User": str(world["io"].id)}
    for path, headers in (
        (f"/complaints/{identifier}", citizen),
        (f"/officer/cases/{identifier}", officer),
        (f"/officer/cases/{identifier}/evidence", officer),
        (f"/evidence/{identifier}/file", citizen),
    ):
        assert client.get(path, headers=headers).status_code == 422
    assert client.post(f"/notifications/{identifier}/read", headers=citizen).status_code == 422
    assert client.get("/me", headers={"X-Demo-User": str(identifier)}).status_code == 422


@pytest.mark.parametrize("field,value", [
    ("station_id", 2**63), ("district_id", 2**63), ("evidence_ids", [2**63]),
])
def test_complaint_body_ids_are_validated(client, world, field, value):
    response = client.post("/complaints", headers={"X-Demo-User": str(world["citizen"].id)},
                           json={"narrative": "A fake bank KYC caller took my money", field: value})
    assert response.status_code == 422


def test_assignment_and_station_filter_ids_are_validated(client, world):
    headers = {"X-Demo-User": str(world["sho"].id)}
    assert client.post("/officer/cases/1/assign", headers=headers,
                       json={"io_id": 2**63, "note": "Reassign to an officer"}).status_code == 422
    assert client.get(f"/officer/officers?station_id={2**63}", headers=headers).status_code == 422


def test_auth_mode_and_verified_staff_identity(client, world, db, monkeypatch):
    from datetime import UTC, datetime, timedelta

    import jwt

    assert client.get("/auth/config").json() == {"mode": "demo"}
    secret = "test-only-signing-material-not-a-real-credential-123456789"
    monkeypatch.setattr(settings, "supabase_jwt_secret", secret)
    assert client.get("/auth/config").json() == {"mode": "session"}
    assert client.get("/me", headers=as_user(world["io"])).status_code == 401
    world["io"].auth_uid = "00000000-0000-0000-0000-000000000042"
    db.commit()
    token = jwt.encode({"sub": world["io"].auth_uid, "aud": "authenticated",
                        "exp": datetime.now(UTC) + timedelta(minutes=5)}, secret, algorithm="HS256")
    # An impersonation header cannot override the verified account.
    response = client.get("/me", headers={"Authorization": f"Bearer {token}",
                                          "X-Demo-User": str(world["i4c"].id)})
    assert response.status_code == 200 and response.json()["id"] == world["io"].id
    assert client.get("/admin/demo-mode", headers={"Authorization": f"Bearer {token}"}).status_code == 403
