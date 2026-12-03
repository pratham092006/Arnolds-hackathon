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
