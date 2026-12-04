"""SLA escalation engine: one scan, run every N seconds by the scheduler (app/worker.py).

Per open case, in its own transaction:
  * warnings at 50% and 80% of the SLA (rule 4, supervisor copied at 80%)
  * breach -> escalate one level (rule 5)
Per paused (info-requested) case:
  * citizen reminders on day 1, 3, 6 and auto-close on day 7 (rule 3)
"""

import logging
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clock import policy_days
from app.domain import cases, sla
from app.domain.notify import notify
from app.enums import LEVEL_LABEL, ActionCode, Level, Status
from app.models import Complaint

log = logging.getLogger("escalation")


@dataclass
class ScanResult:
    escalated: list[int] = field(default_factory=list)
    warned: list[int] = field(default_factory=list)
    reminded: list[int] = field(default_factory=list)
    auto_closed: list[int] = field(default_factory=list)


def scan(db: Session, now: datetime) -> ScanResult:
    result = ScanResult()

    active_ids = db.scalars(
        select(Complaint.id).where(
            Complaint.status != Status.CLOSED,
            Complaint.paused.is_(False),
            Complaint.sla_due_at.is_not(None),
        )
    ).all()
    for cid in active_ids:
        try:
            _check_active(db, cid, now, result)
            db.commit()
        except Exception:
            db.rollback()
            log.exception("escalation failed for complaint %s", cid)

    paused_ids = db.scalars(
        select(Complaint.id).where(Complaint.status == Status.INFO_REQUESTED, Complaint.paused)
    ).all()
    for cid in paused_ids:
        try:
            _check_paused(db, cid, now, result)
            db.commit()
        except Exception:
            db.rollback()
            log.exception("reminder check failed for complaint %s", cid)

    return result


def _check_active(db: Session, cid: int, now: datetime, result: ScanResult) -> None:
    # Row lock on Postgres so two workers never escalate the same case twice.
    c = db.scalars(select(Complaint).where(Complaint.id == cid).with_for_update()).one()
    if c.paused or c.status == Status.CLOSED or c.sla_due_at is None:
        return

    if now >= c.sla_due_at:
        label = LEVEL_LABEL[Level(c.level)]
        hours = (c.sla_due_at - c.sla_started_at).total_seconds() / 3600
        reason = f"No action by {label} within the SLA"
        if cases.escalate(db, c, now, reason=reason, breach=True):
            result.escalated.append(c.id)
            log.info("escalated %s to L%s (%.4fh SLA)", c.ack_no, c.level, hours)
        return

    pct = sla.elapsed_pct(c, now)
    for threshold in (80, 50):
        if pct >= threshold and c.sla_warned_pct < threshold:
            c.sla_warned_pct = threshold
            msg = f"{c.ack_no}: {threshold}% of the SLA used. Due {c.sla_due_at:%d %b %H:%M} UTC."
            notify(db, c.owner_id, msg, c.id, channel="inapp")
            if threshold == 80:
                cases._notify_supervisor(db, c, f"[cc] {msg}")
            cases._event(db, c, ActionCode.SLA_WARNING, now, note=f"{threshold}% of SLA used")
            result.warned.append(c.id)
            break


def _check_paused(db: Session, cid: int, now: datetime, result: ScanResult) -> None:
    c = db.scalars(select(Complaint).where(Complaint.id == cid).with_for_update()).one()
    if not c.paused or c.paused_at is None:
        return
    waited = now - c.paused_at

    if waited >= policy_days(cases.AUTO_CLOSE_DAYS):
        cases._transition(db, c, ActionCode.AUTO_CLOSE, now,
                          note="No reply from citizen in 7 days")
        c.paused, c.sla_due_at = False, None
        notify(db, c.citizen_id, f"Your complaint {c.ack_no} was closed because we did not "
               "hear back. You can reopen it from the tracker.", c.id)
        result.auto_closed.append(c.id)
        return

    due_reminders = sum(1 for d in cases.REMINDER_DAYS if waited >= policy_days(d))
    if due_reminders > c.reminders_sent:
        c.reminders_sent = due_reminders
        day = cases.REMINDER_DAYS[due_reminders - 1]
        notify(db, c.citizen_id, f"Reminder (day {day}): the officer on {c.ack_no} is waiting "
               "for information from you.", c.id)
        cases._event(db, c, ActionCode.CITIZEN_REMINDER, now, note=f"Day {day} reminder")
        result.reminded.append(c.id)


def fast_forward(db: Session, c: Complaint, now: datetime) -> bool:
    """Demo control: pull the case's deadline to `now` and run the normal breach path.

    Everything a real breach does still happens (SLA_BREACH event, accountability report,
    notifications, L2 email); the reason says it was fast-forwarded so the audit log stays
    honest. Raises RuleViolation if the case has no running clock or is already at L4.
    """
    if c.status == Status.CLOSED or c.paused or c.sla_due_at is None:
        raise cases.RuleViolation("This case has no running SLA clock to fast-forward")
    if c.level >= Level.L4_I4C:
        raise cases.RuleViolation("Already at I4C (L4), the top of the ladder")
    c.sla_due_at = now
    label = LEVEL_LABEL[Level(c.level)]
    reason = f"No action by {label} within the SLA (demo: clock fast-forwarded)"
    return cases.escalate(db, c, now, reason=reason, breach=True)
