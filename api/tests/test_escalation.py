"""Escalation engine: every rule in the PRD's "Escalation engine" section."""

from datetime import timedelta

import pytest

from app.clock import runtime
from app.domain import cases, escalation
from app.domain.state_machine import InvalidTransition, next_status
from app.enums import ActionCode, Level, Status
from app.models import CaseEvent, Notification
from tests.conftest import T0, file_complaint

H = timedelta(hours=1)


def codes(c):
    return [e.action_code for e in c.events]


# ---------------------------------------------------------------- state machine


def test_state_machine_happy_path():
    s = next_status(None, ActionCode.SUBMIT)
    for action in (ActionCode.AUTO_ASSIGN, ActionCode.ACKNOWLEDGE, ActionCode.ACTION_TAKEN,
                   ActionCode.CLOSE):
        s = next_status(s, action)
    assert s == Status.CLOSED


def test_state_machine_rejects_invalid():
    with pytest.raises(InvalidTransition):
        next_status(Status.SUBMITTED, ActionCode.CLOSE)
    with pytest.raises(InvalidTransition):
        next_status(Status.CLOSED, ActionCode.ACKNOWLEDGE)
    assert next_status(Status.ASSIGNED, ActionCode.VIEW) == Status.ASSIGNED


# ---------------------------------------------------------------- creation & SLA


def test_new_complaint_assigned_to_least_loaded_io_with_ack_sla(db, world):
    c = file_complaint(db, world, amount=0)
    assert c.status == Status.ASSIGNED
    assert c.level == Level.L0_STATION_IO
    assert c.owner_id == world["io"].id
    assert not c.golden_hour
    assert c.sla_due_at == T0 + 24 * H  # L0 acknowledge in 24h
    # Second case goes to the other IO.
    assert file_complaint(db, world, amount=0).owner_id == world["io2"].id


def test_golden_hour_uses_compressed_timer(db, world):
    c = file_complaint(db, world, transaction_at=T0 - 2 * H)
    assert c.golden_hour
    assert c.sla_due_at == T0 + timedelta(minutes=30)


def test_old_transaction_is_not_golden_hour(db, world):
    assert not file_complaint(db, world, transaction_at=T0 - 30 * H).golden_hour


# ---------------------------------------------------------------- the ladder


def test_no_action_climbs_ladder_and_stops_at_i4c(db, world):
    c = file_complaint(db, world, amount=0)
    now = T0
    expected = [(Level.L1_SHO, "sho", 24), (Level.L2_DISTRICT_SP, "sp", 48),
                (Level.L3_STATE_NODAL, "state", 72), (Level.L4_I4C, "i4c", None)]
    for level, owner, next_hours in expected:
        now = c.sla_due_at
        res = escalation.scan(db, now)
        assert res.escalated == [c.id]
        assert c.level == level and c.owner_id == world[owner].id
        if next_hours is None:
            assert c.sla_due_at is None  # I4C: monitoring only
        else:
            assert c.sla_due_at == now + next_hours * H
    assert escalation.scan(db, now + 1000 * H).escalated == []
    assert codes(c).count(ActionCode.SLA_BREACH) == 4
    assert c.breached_levels == [0, 1, 2, 3]
    # Previous owners stay as contributors (rule 5) and can still act.
    assert cases.is_contributor(db, c, world["io"].id)
    # Citizen got an SMS for each escalation.
    db.flush()
    msgs = db.query(Notification).filter_by(user_id=world["citizen"].id).all()
    assert any("escalated to District SP Cyber" in n.message for n in msgs)


def test_golden_hour_climbs_fast(db, world):
    c = file_complaint(db, world, transaction_at=T0)
    escalation.scan(db, T0 + timedelta(minutes=31))
    assert c.level == Level.L1_SHO
    assert c.sla_due_at == T0 + timedelta(minutes=31) + H  # L1 golden = 1h


def test_breach_charged_to_owner_who_missed_it(db, world):
    c = file_complaint(db, world, amount=0)
    escalation.scan(db, c.sla_due_at)
    breach = next(e for e in c.events if e.action_code == ActionCode.SLA_BREACH)
    assert breach.owner_id == world["io"].id


def test_not_due_means_no_escalation(db, world):
    c = file_complaint(db, world, amount=0)
    assert escalation.scan(db, T0 + 23 * H).escalated == []
    assert c.level == 0


# ---------------------------------------------------------------- rule 1 & 2


def test_view_does_not_reset_but_action_does(db, world):
    c = file_complaint(db, world, amount=0)
    cases._event(db, c, ActionCode.VIEW, T0 + H, actor_id=world["io"].id)
    assert c.sla_due_at == T0 + 24 * H
    cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "Called victim", T0 + 2 * H)
    assert c.acknowledged and c.status == Status.UNDER_INVESTIGATION
    assert c.sla_due_at == T0 + 2 * H + 72 * H  # first-action phase


def test_action_needs_note(db, world):
    c = file_complaint(db, world, amount=0)
    with pytest.raises(cases.RuleViolation):
        cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "  ", T0)


def test_same_action_twice_does_not_reset_clock(db, world):
    c = file_complaint(db, world, amount=0)
    cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "Called victim", T0)
    cases.officer_action(db, c, world["io"], ActionCode.UNDER_REVIEW, "looking", T0 + H)
    due = c.sla_due_at
    cases.officer_action(db, c, world["io"], ActionCode.UNDER_REVIEW, "still", T0 + 2 * H)
    assert c.sla_due_at == due
    assert ActionCode.GAMING_ALERT in codes(c)


def test_under_review_spam_alerts_supervisor(db, world):
    c = file_complaint(db, world, amount=0)
    for i in range(4):
        cases.officer_action(db, c, world["io"], ActionCode.UNDER_REVIEW, f"review {i}",
                             T0 + i * H)
    assert c.under_review_streak == 4
    db.flush()
    sho_msgs = db.query(Notification).filter_by(user_id=world["sho"].id).all()
    assert any("under review" in n.message for n in sho_msgs)


def test_unrelated_officer_cannot_act(db, world):
    c = file_complaint(db, world, amount=0)
    with pytest.raises(cases.PermissionDenied):
        cases.officer_action(db, c, world["sp_other"], ActionCode.ACKNOWLEDGE, "hi", T0)
    # The SP of the right district can.
    cases.officer_action(db, c, world["sp"], ActionCode.ACKNOWLEDGE, "taking a look", T0)


# ---------------------------------------------------------------- rule 3 (pause)


def test_info_request_pauses_clock_and_resumes_with_remaining(db, world):
    c = file_complaint(db, world, amount=0)
    cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "Called victim", T0)
    cases.officer_action(db, c, world["io"], ActionCode.INFO_REQUESTED, "Send bank statement",
                         T0 + 10 * H)
    assert c.paused and c.status == Status.INFO_REQUESTED
    assert escalation.scan(db, T0 + 500 * H).escalated == []  # paused cases never escalate
    # (that scan auto-closed it, so use a fresh case for the resume path)

    c2 = file_complaint(db, world, amount=0)
    io = next(u for u in (world["io"], world["io2"]) if u.id == c2.owner_id)
    cases.officer_action(db, c2, io, ActionCode.ACKNOWLEDGE, "Called victim", T0)
    cases.officer_action(db, c2, io, ActionCode.INFO_REQUESTED, "Need UTR", T0 + 10 * H)
    remaining = c2.paused_remaining_seconds
    cases.citizen_provides_info(db, c2, world["citizen"], "UTR is 123456789012", T0 + 30 * H)
    assert not c2.paused and c2.status == Status.UNDER_INVESTIGATION
    assert c2.sla_due_at == T0 + 30 * H + timedelta(seconds=remaining)


def test_reminders_then_auto_close(db, world):
    c = file_complaint(db, world, amount=0)
    cases.officer_action(db, c, world["io"], ActionCode.ACKNOWLEDGE, "Called victim", T0)
    cases.officer_action(db, c, world["io"], ActionCode.INFO_REQUESTED, "Need UTR", T0)
    day = timedelta(days=1)
    assert escalation.scan(db, T0 + day).reminded == [c.id]
    assert escalation.scan(db, T0 + day * 2).reminded == []
    assert escalation.scan(db, T0 + day * 3).reminded == [c.id]
    assert escalation.scan(db, T0 + day * 6).reminded == [c.id]
    assert c.reminders_sent == 3
    assert escalation.scan(db, T0 + day * 7).auto_closed == [c.id]
    assert c.status == Status.CLOSED


# ---------------------------------------------------------------- rule 4 (warnings)


def test_warnings_at_50_and_80_percent(db, world):
    c = file_complaint(db, world, amount=0)  # 24h ack SLA
    assert escalation.scan(db, T0 + 11 * H).warned == []
    assert escalation.scan(db, T0 + 12 * H).warned == [c.id]
    assert escalation.scan(db, T0 + 13 * H).warned == []
    assert escalation.scan(db, T0 + 20 * H).warned == [c.id]
    assert c.sla_warned_pct == 80
    db.flush()
    sho_msgs = db.query(Notification).filter_by(user_id=world["sho"].id).all()
    assert any(n.message.startswith("[cc]") for n in sho_msgs)  # supervisor copied at 80%


# ---------------------------------------------------------------- rule 6 (citizen)


def test_citizen_escalation_rules(db, world):
    c = file_complaint(db, world, amount=0)
    with pytest.raises(cases.RuleViolation):  # no breach, not stalled
        cases.citizen_request_escalation(db, c, world["citizen"], "Nobody called me", T0 + H)
    now = T0 + 25 * H  # SLA lapsed, before the worker noticed
    with pytest.raises(cases.RuleViolation):  # reason required
        cases.citizen_request_escalation(db, c, world["citizen"], "", now)
    cases.citizen_request_escalation(db, c, world["citizen"], "Nobody called me", now)
    assert c.level == Level.L1_SHO
    assert ActionCode.CITIZEN_ESCALATION in codes(c)
    # Once per level: L0 used up, but L1 is fine after the earlier breach... except that this
    # was a citizen escalation, not a breach. A stall of 7 days unlocks it.
    with pytest.raises(cases.RuleViolation):
        cases.citizen_request_escalation(db, c, world["citizen"], "Still nothing", now + H)
    cases.citizen_request_escalation(db, c, world["citizen"], "Still nothing",
                                     T0 + timedelta(days=7, hours=1))
    assert c.level == Level.L2_DISTRICT_SP
    assert c.citizen_escalated_levels == [0, 1]


# ---------------------------------------------------------------- rule 7 (de-escalation)


def test_supervisor_assigns_new_io_returns_to_l0(db, world):
    c = file_complaint(db, world, amount=0)
    escalation.scan(db, c.sla_due_at)
    escalation.scan(db, c.sla_due_at)
    assert c.level == Level.L2_DISTRICT_SP
    now = T0 + 100 * H
    cases.assign_io(db, c, world["sp"], world["io2"], "Kale to take over", now)
    assert c.level == 0 and c.owner_id == world["io2"].id and c.status == Status.ASSIGNED
    assert c.sla_due_at == now + 24 * H  # fresh ack SLA
    hist = [e.action_code for e in c.events if e.action_code in
            (ActionCode.ESCALATED, ActionCode.ASSIGN_IO)]
    assert hist == [ActionCode.ESCALATED, ActionCode.ESCALATED, ActionCode.ASSIGN_IO]


# ---------------------------------------------------------------- rule 8 / audit


def test_case_events_are_append_only(db, world):
    c = file_complaint(db, world, amount=0)
    ev = db.query(CaseEvent).filter_by(complaint_id=c.id).first()
    ev.note = "tampered"
    with pytest.raises(PermissionError):
        db.flush()
    db.rollback()
    db.delete(db.query(CaseEvent).first())
    with pytest.raises(PermissionError):
        db.flush()
    db.rollback()


# ---------------------------------------------------------------- demo mode


def test_demo_mode_hours_become_seconds(db, world):
    runtime.demo_mode, runtime.demo_seconds_per_hour = True, 1.0
    try:
        c = file_complaint(db, world, amount=0)
        assert c.sla_due_at == T0 + timedelta(seconds=24)
        escalation.scan(db, T0 + timedelta(seconds=24))
        assert c.level == Level.L1_SHO
        assert c.sla_due_at == T0 + timedelta(seconds=48)
    finally:
        runtime.demo_mode = False
