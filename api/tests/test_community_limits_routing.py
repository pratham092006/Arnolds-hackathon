import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.domain import cases
from app.enums import ActionCode
from app.models import Notification, Station
from app.rate_limit import SlidingWindow
from app.station_routing import choose_station
from tests.conftest import T0, as_user, file_complaint
from tests.test_api import file


def test_suspect_report_is_normalised_and_unique(client, world):
    headers = as_user(world["citizen"])
    body = {"type": "upi", "value": "FRAUD@YBL", "note": "Suspicious caller"}
    r = client.post("/checker/report", headers=headers, json=body)
    assert r.status_code == 200 and r.json()["value"] == "fraud@ybl"
    assert r.json()["report_count"] == 1
    assert client.post("/checker/report", headers=headers, json=body).status_code == 409
    assert client.post("/checker/report", json=body).status_code == 401
    r = client.post("/checker/check", json={"text": "pay fraud@ybl"})
    # One unverified report is not enough to brand an identifier a scam.
    assert r.json()["verdict"] == "suspicious"


def test_feedback_only_once_after_closure_and_flags_low_rating(client, db, world):
    c = file_complaint(db, world)
    url = f"/complaints/{c.id}/feedback"
    headers = as_user(world["citizen"])
    assert client.post(url, headers=headers, json={"rating": 1}).status_code == 409
    cases.officer_action(db, c, world["io"], ActionCode.BANK_CONTACTED, "Bank called", T0)
    cases.officer_action(db, c, world["io"], ActionCode.CLOSE, "Resolved case", T0)
    db.commit()
    assert client.post(url, headers=headers, json={"rating": 2}).json()["review_requested"]
    assert client.post(url, headers=headers, json={"rating": 4}).status_code == 409
    assert db.scalar(select(Notification).where(Notification.user_id == world["sho"].id))


def test_public_aggregates_never_return_personal_fields(client, world):
    file(client, world)
    stats = client.get("/public/stats")
    assert stats.status_code == 200 and stats.json()[0]["complaints"] == 1
    assert stats.json()[0]["median_first_response_hours"] is None
    assert client.get("/public/trends").json()[0]["subcategory"] == "fake_kyc_fraud"
    for term in ("9876543210", "Ramesh", "citizen_id", "narrative", "owner_id"):
        assert term not in stats.text


def test_rate_limit_and_window_expiry(monkeypatch):
    now = [1.0]
    monkeypatch.setattr("app.rate_limit.time.monotonic", lambda: now[0])
    limiter = SlidingWindow()
    limiter.check(("test", 1), 1, 60)
    with pytest.raises(HTTPException) as error:
        limiter.check(("test", 1), 1, 60)
    assert error.value.status_code == 429 and error.value.headers["Retry-After"] == "60"
    limiter.check(("test", 2), 1, 60)
    now[0] = 61.0
    limiter.check(("test", 1), 1, 60)


def test_checker_http_rate_limit(client):
    for _ in range(20):
        assert client.post("/checker/check", json={"text": "hello"}).status_code == 200
    response = client.post("/checker/check", json={"text": "hello"})
    assert response.status_code == 429 and "Retry-After" in response.headers


def test_routing_uses_least_loaded_station_and_rejects_unknown_pincode(db, world):
    original = world["station"]
    extra = Station(name="Another Nashik station", district_id=original.district_id)
    db.add(extra)
    db.commit()
    file_complaint(db, world)
    assert (
        choose_station(
            db, world["citizen"], station_id=None, district_id=original.district_id, pincode=None
        )
        == extra.id
    )
    assert (
        choose_station(db, world["citizen"], station_id=original.id, district_id=None, pincode=None)
        == original.id
    )
    with pytest.raises(HTTPException):
        choose_station(db, world["citizen"], station_id=None, district_id=None, pincode="999999")
    with pytest.raises(HTTPException):
        choose_station(db, world["citizen"], station_id=999, district_id=None, pincode=None)
