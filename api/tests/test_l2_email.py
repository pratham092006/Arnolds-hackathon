"""L2 escalation email: sent once, only after commit, only when SMTP is configured, no PII."""

import pytest

from app import mailer
from app.config import settings
from app.domain import cases
from tests.conftest import T0, file_complaint


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(settings, "smtp_user", "demo@example.com")
    monkeypatch.setattr(settings, "smtp_password", "app-password")
    monkeypatch.setattr(settings, "l2_alert_email", "l2-officer@example.com")
    # Deliver synchronously and capture instead of opening a socket.
    monkeypatch.setattr(mailer, "_deliver", lambda to, subject, body: sent.append((to, subject, body)))
    monkeypatch.setattr(mailer.threading, "Thread",
                        lambda target, args, daemon: type("T", (), {"start": lambda self: target(*args)})())
    return sent


def test_email_sent_when_case_reaches_l2(db, world, outbox):
    c = file_complaint(db, world)
    cases.escalate(db, c, T0, reason="No action by Station IO within the SLA", breach=True)
    db.commit()
    assert outbox == []  # L1 is not emailed

    cases.escalate(db, c, T0, reason="No action by SHO within the SLA", breach=True)
    assert outbox == []  # nothing before the commit
    db.commit()

    assert len(outbox) == 1
    to, subject, body = outbox[0]
    assert to == "l2-officer@example.com"
    assert c.ack_no in subject and "L2" in subject
    assert "SP Nashik" in body and f"/officer/cases/{c.id}" in body
    # The missed-deadline report rides along: who failed and who has it now.
    assert "MISSED-DEADLINE REPORT" in body and "PI Deshmukh, Station In-charge (SHO)" in body
    # No citizen PII in an email that leaves the system.
    assert world["citizen"].phone not in body and "fraud@ybl" not in body and "Ramesh" not in body


def test_rolled_back_escalation_sends_nothing(db, world, outbox):
    c = file_complaint(db, world)
    cases.escalate(db, c, T0, reason="first", breach=True)
    db.commit()
    cases.escalate(db, c, T0, reason="second", breach=True)
    db.rollback()
    db.commit()
    assert outbox == []


def test_no_email_without_smtp_settings(db, world, monkeypatch):
    sent = []
    monkeypatch.setattr(mailer, "_deliver", lambda *a: sent.append(a))
    monkeypatch.setattr(settings, "l2_alert_email", "l2-officer@example.com")  # but no SMTP creds
    c = file_complaint(db, world)
    for reason in ("first", "second"):
        cases.escalate(db, c, T0, reason=reason, breach=True)
        db.commit()
    assert c.level == 2 and sent == []


def test_owner_supervisor_can_reassign_own_l2_case(db, world):
    """Regression: SP owns the escalated case and reassigns it (owner == supervisor)."""
    c = file_complaint(db, world)
    for reason in ("first", "second"):
        cases.escalate(db, c, T0, reason=reason, breach=True)
        db.commit()
    assert c.owner_id == world["sp"].id
    cases.assign_io(db, c, world["sp"], world["io2"], "Take this up today", T0)
    db.commit()
    assert c.level == 0 and c.owner_id == world["io2"].id
