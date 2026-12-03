"""Missed-deadline reports (rule 8): what is recorded, who is told, who can see it."""

from datetime import timedelta

import pytest
from sqlalchemy import select

from app.domain import cases, escalation
from app.enums import ActionCode, Level
from app.models import EscalationReport, Notification
from tests.conftest import T0, as_user, file_complaint

MIN = timedelta(minutes=1)


def reports(db, c):
    return db.scalars(select(EscalationReport).where(EscalationReport.complaint_id == c.id)
                      .order_by(EscalationReport.id)).all()


def inbox(db, user):
    return [n.message for n in db.scalars(
        select(Notification).where(Notification.user_id == user.id)).all()]


def test_breach_files_a_report_against_the_officer_who_missed_it(db, world):
    c = file_complaint(db, world)  # money lost, time unknown: Golden Hour, 30 min to acknowledge
    assert c.golden_hour and c.owner_id == world["io"].id
    cases._event(db, c, ActionCode.VIEW, T0 + 5 * MIN, actor_id=world["io"].id)  # opened, no action
    db.commit()
    escalation.scan(db, T0 + 16 * MIN)  # 50% warning
    escalation.scan(db, T0 + 25 * MIN)  # 80% warning
    escalation.scan(db, T0 + 42 * MIN)  # 12 min past the deadline -> escalates to SHO

    assert c.level == Level.L1_SHO and c.owner_id == world["sho"].id
    (r,) = reports(db, c)
    assert r.kind == "sla_breach"
    assert (r.from_level, r.to_level) == (0, 1)
    assert r.failed_officer_id == world["io"].id and r.sent_to_id == world["sho"].id
    assert r.assigned_at == T0 and r.sla_due_at == T0 + 30 * MIN
    assert r.overdue_minutes == 12
    assert r.acknowledged is False and r.actions_taken == 0 and r.times_opened == 1
    assert r.warnings_ignored == [50, 80]
    assert r.prior_misses == 0
    assert r.facts["failed_officer"] == {"id": world["io"].id, "name": "SI Patil", "role": "io",
                                         "station": "Cyber Cell, Nashik"}
    text = r.report_text
    for expected in ("MISSED-DEADLINE REPORT", c.ack_no, "SI Patil, Investigating Officer",
                     "GOLDEN HOUR", "12 min late", "opened the case 1 time(s), recorded no action",
                     "50%, 80%", "Missed deadlines:   1 in total", "PI Deshmukh"):
        assert expected in text, expected
    # The report never carries the citizen's identity.
    for pii in (world["citizen"].name, world["citizen"].phone, "fraud@ybl"):
        assert pii not in text

    assert any(m.startswith(f"MISSED DEADLINE on {c.ack_no}: SI Patil") and "12 min late" in m
               for m in inbox(db, world["sho"]))
    assert (f"Recorded against you: {c.ack_no} was escalated to Station in-charge (SHO) because "
            "its deadline passed (12 min late). Missed deadlines on record: 1.") in inbox(db, world["io"])


def test_repeat_misses_are_counted_and_each_level_gets_its_own_report(db, world):
    c = file_complaint(db, world)
    escalation.scan(db, T0 + 31 * MIN)  # IO misses -> SHO (1 h golden SLA)
    escalation.scan(db, T0 + 92 * MIN)  # SHO misses -> SP
    first, second = reports(db, c)
    assert first.failed_officer_id == world["io"].id
    assert second.failed_officer_id == world["sho"].id and second.sent_to_id == world["sp"].id
    assert second.assigned_at == T0 + 31 * MIN  # when the SHO received it

    # The same IO misses a second case: the new report remembers the first.
    second_case = file_complaint(db, world, now=T0 + 2 * timedelta(hours=1))
    if second_case.owner_id != world["io"].id:  # least-loaded routing may pick SI Kale
        second_case = file_complaint(db, world, now=T0 + 2 * timedelta(hours=1))
    assert second_case.owner_id == world["io"].id
    escalation.scan(db, T0 + 3 * timedelta(hours=1))
    (again,) = reports(db, second_case)
    assert again.prior_misses == 1 and "Missed deadlines:   2 in total" in again.report_text


def test_acknowledged_but_no_follow_up_is_recorded(db, world):
    c = file_complaint(db, world)
    cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "Seen, calling bank", T0 + MIN)
    db.commit()
    escalation.scan(db, c.sla_due_at + MIN)
    (r,) = reports(db, c)
    assert r.acknowledged is True and r.actions_taken == 1
    assert r.facts["actions"] == ["acknowledge"] and r.facts["sla_phase"] == "act"
    assert "What they did:      acknowledge" in r.report_text


def test_citizen_escalation_is_reported_but_not_charged_as_a_miss(db, world):
    c = file_complaint(db, world)
    escalation.scan(db, T0 + 31 * MIN)  # breach: L0 -> L1
    cases.citizen_request_escalation(db, c, world["citizen"], "Nobody has called me back",
                                     T0 + 40 * MIN)
    db.commit()
    breach, citizen = reports(db, c)
    assert breach.kind == "sla_breach" and breach.failed_officer_id == world["io"].id
    assert citizen.kind == "citizen_request" and citizen.failed_officer_id == world["sho"].id
    assert citizen.overdue_minutes is None  # the SHO's 1 h clock had not run out
    assert not any(m.startswith("Recorded against you") for m in inbox(db, world["sho"]))
    assert any(m.startswith(f"CITIZEN ESCALATION on {c.ack_no}") and "PI Deshmukh had the case" in m
               for m in inbox(db, world["sp"]))


def test_reports_are_append_only(db, world):
    c = file_complaint(db, world)
    escalation.scan(db, T0 + 31 * MIN)
    (r,) = reports(db, c)
    r.reason = "edited"
    with pytest.raises(PermissionError):
        db.commit()
    db.rollback()
    db.delete(db.get(EscalationReport, r.id))
    with pytest.raises(PermissionError):
        db.commit()


def test_case_view_and_accountability_api(client, db, world):
    c = file_complaint(db, world)
    escalation.scan(db, T0 + 31 * MIN)

    case = client.get(f"/officer/cases/{c.id}", headers=as_user(world["sho"])).json()
    (rep,) = case["escalation_reports"]
    assert rep["failed_officer_name"] == "SI Patil" and rep["sent_to_name"] == "PI Deshmukh"
    assert rep["golden_hour"] is True and rep["overdue_minutes"] == 1

    acc = client.get("/supervisor/accountability", headers=as_user(world["sp"])).json()
    (row,) = acc["officers"]
    assert row["name"] == "SI Patil" and row["missed_deadlines"] == 1
    assert row["golden_hour_misses"] == 1 and row["station"] == "Cyber Cell, Nashik"
    assert [r["ack_no"] for r in acc["reports"]] == [c.ack_no]

    # Another district's SP sees nothing; an IO may not open the supervisor view at all.
    other = client.get("/supervisor/accountability", headers=as_user(world["sp_other"])).json()
    assert other == {"officers": [], "reports": []}
    assert client.get("/supervisor/accountability",
                      headers=as_user(world["io"])).status_code == 403
    assert client.get("/supervisor/accountability").status_code == 401


def test_supervisor_does_not_inherit_the_ios_acknowledgement(db, world):
    c = file_complaint(db, world)
    cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "Seen", T0 + MIN)
    db.commit()
    escalation.scan(db, c.sla_due_at + MIN)  # IO misses the action deadline -> SHO
    escalation.scan(db, c.sla_due_at + MIN)  # SHO does nothing -> SP
    _io_report, sho_report = reports(db, c)
    assert sho_report.failed_officer_id == world["sho"].id
    assert sho_report.acknowledged is False and sho_report.actions_taken == 0
