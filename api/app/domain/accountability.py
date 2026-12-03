"""Missed-deadline reports (rule 8: the breach is charged to the owner who missed it).

Every escalation, automatic or citizen-requested, files one EscalationReport. It records who
had the case, when they got it, the deadline, how late it went, what they did (or didn't) in
that time, which warnings they ignored and how often they have missed before. The report goes
to the officer who now owns the case, a copy of the fact goes to the officer who missed it,
and from L2 upwards the full report is emailed (no citizen PII in it).

Two steps, because escalate() changes the owner in between:
    draft = snapshot(db, c, now)                  # before the owner changes
    file_report(db, c, draft, now, ...)           # after the new owner is known
"""

from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai.taxonomy import LABELS
from app.clock import runtime
from app.domain import sla
from app.domain.notify import notify
from app.domain.state_machine import OFFICER_ACTIONS
from app.enums import LEVEL_LABEL, ActionCode, Level, Role
from app.models import Complaint, EscalationReport, Station, User

ROLE_LABEL = {
    Role.IO: "Investigating Officer",
    Role.SHO: "Station In-charge (SHO)",
    Role.SP: "District SP / DCP Cyber",
    Role.STATE_NODAL: "State Nodal Officer",
    Role.I4C_ADMIN: "I4C, Ministry of Home Affairs",
}

# Events that hand a case to a new owner; the latest one tells us when the owner got it.
OWNERSHIP_EVENTS = {ActionCode.AUTO_ASSIGN, ActionCode.ESCALATED, ActionCode.CITIZEN_ESCALATION,
                    ActionCode.ASSIGN_IO}

KIND_BREACH = "sla_breach"
KIND_CITIZEN = "citizen_request"


@dataclass
class Draft:
    """What the case looked like the moment before it escalated."""

    from_level: int
    officer: User | None
    station_name: str | None
    assigned_at: datetime | None
    sla_started_at: datetime | None
    sla_due_at: datetime | None
    sla_phase: str
    sla_minutes: int | None
    acknowledged: bool
    actions: list[str] = field(default_factory=list)
    times_opened: int = 0
    warnings_ignored: list[int] = field(default_factory=list)
    prior_misses: int = 0


def policy_minutes(seconds: float) -> float:
    """Real seconds -> SLA minutes, so demo-mode reports read like real ones."""
    if runtime.demo_mode:
        return seconds / runtime.demo_seconds_per_hour * 60
    return seconds / 60


def fmt_minutes(minutes: float | None) -> str:
    if minutes is None:
        return "n/a"
    m = max(0, round(minutes))
    if m < 60:
        return f"{m} min"
    if m < 48 * 60:
        h, r = divmod(m, 60)
        return f"{h} h {r} min" if r else f"{h} h"
    return f"{m / 1440:.1f} days"


def _when(dt: datetime | None) -> str:
    return f"{dt:%d %b %Y %H:%M:%S} UTC" if dt else "n/a"


def snapshot(db: Session, c: Complaint, now: datetime) -> Draft:
    officer = db.get(User, c.owner_id) if c.owner_id else None
    events = list(c.events)
    handover = next((e for e in reversed(events) if e.action_code in OWNERSHIP_EVENTS), None)
    assigned_at = handover.created_at if handover else c.created_at
    mine = [e for e in events if e.created_at >= assigned_at and officer
            and e.actor_id == officer.id]
    station = db.get(Station, officer.station_id) if officer and officer.station_id else None
    prior = 0
    if officer:
        prior = db.scalar(select(func.count(EscalationReport.id)).where(
            EscalationReport.failed_officer_id == officer.id,
            EscalationReport.kind == KIND_BREACH)) or 0
    # Only the warnings from the clock that just ran out (a reset starts a new clock).
    warned = sorted({int(e.note.split("%")[0]) for e in events
                     if e.action_code == ActionCode.SLA_WARNING and e.note
                     and e.created_at >= c.sla_started_at and e.note.split("%")[0].isdigit()})
    return Draft(
        from_level=c.level,
        officer=officer,
        station_name=station.name if station else None,
        assigned_at=assigned_at,
        sla_started_at=c.sla_started_at,
        sla_due_at=c.sla_due_at,
        sla_phase="acknowledge" if sla.phase_for(c) == "ack" else "act",
        sla_minutes=sla.sla_minutes(db, c),
        # Only this officer's own acknowledgement counts (the case flag may be an earlier IO's).
        acknowledged=any(e.action_code == ActionCode.ACKNOWLEDGE for e in mine),
        actions=[e.action_code for e in mine if e.action_code in OFFICER_ACTIONS],
        times_opened=sum(1 for e in mine if e.action_code == ActionCode.VIEW),
        warnings_ignored=warned,
        prior_misses=prior,
    )


def file_report(
    db: Session,
    c: Complaint,
    d: Draft,
    now: datetime,
    *,
    kind: str,
    reason: str,
) -> EscalationReport:
    sent_to = db.get(User, c.owner_id) if c.owner_id else None
    overdue = (policy_minutes((now - d.sla_due_at).total_seconds())
               if d.sla_due_at and now > d.sla_due_at else None)
    if d.officer is None:
        miss = 0
    else:
        miss = d.prior_misses + (1 if kind == KIND_BREACH else 0)

    officer_line = "Nobody was assigned (routing gap)"
    if d.officer:
        role = ROLE_LABEL.get(Role(d.officer.role), d.officer.role)
        officer_line = f"{d.officer.name}, {role}" + (f", {d.station_name}" if d.station_name else "")
    if d.actions:
        did = ", ".join(a.replace("_", " ") for a in d.actions)
    elif d.times_opened:
        did = f"opened the case {d.times_opened} time(s), recorded no action"
    else:
        did = "never opened the case, recorded no action"
    deadline = _when(d.sla_due_at)
    if d.sla_minutes is not None:
        deadline += f" ({fmt_minutes(d.sla_minutes)} to {d.sla_phase})"

    facts = {
        "ack_no": c.ack_no,
        "crime_type": LABELS.get(c.subcategory, c.subcategory),
        "amount_lost": c.amount_lost,
        "golden_hour": c.golden_hour,
        "filed_at": c.created_at.isoformat(),
        "citizen_waiting_minutes": round(policy_minutes((now - c.created_at).total_seconds()), 1),
        "failed_officer": None if d.officer is None else {
            "id": d.officer.id, "name": d.officer.name, "role": d.officer.role,
            "station": d.station_name,
        },
        "sent_to": None if sent_to is None else {
            "id": sent_to.id, "name": sent_to.name, "role": sent_to.role,
        },
        "sla_phase": d.sla_phase,
        "sla_minutes": d.sla_minutes,
        "actions": d.actions,
        "demo_mode": runtime.demo_mode,
    }

    lines: list[str | None] = [
        f"MISSED-DEADLINE REPORT  {c.ack_no}",
        "",
        f"Case:              {facts['crime_type']}, Rs {c.amount_lost:,.0f} lost"
        + (", GOLDEN HOUR" if c.golden_hour else ""),
        f"Filed:             {_when(c.created_at)}",
        f"Citizen waiting:   {fmt_minutes(facts['citizen_waiting_minutes'])}",
        "",
        "Officer responsible",
        f"  {officer_line}",
        f"  Had the case since: {_when(d.assigned_at)}",
        f"  Deadline:           {deadline}",
        f"  Escalated:          {_when(now)}"
        + (f" ({fmt_minutes(overdue)} late)" if overdue is not None else ""),
        f"  Acknowledged:       {'yes' if d.acknowledged else 'no'}",
        f"  What they did:      {did}",
        f"  Warnings ignored:   {', '.join(f'{w}%' for w in d.warnings_ignored) or 'none sent'}",
        f"  Missed deadlines:   {miss} in total" if d.officer else None,
        "",
        f"Escalated from {LEVEL_LABEL[Level(d.from_level)]} to {LEVEL_LABEL[Level(c.level)]}"
        + (f": now with {sent_to.name}" if sent_to else ": no officer found at this level"),
        f"Reason: {reason}",
    ]
    text = "\n".join(line for line in lines if line is not None)

    report = EscalationReport(
        complaint_id=c.id, kind=kind, from_level=d.from_level, to_level=c.level,
        failed_officer_id=d.officer.id if d.officer else None,
        sent_to_id=sent_to.id if sent_to else None,
        assigned_at=d.assigned_at, sla_due_at=d.sla_due_at,
        overdue_minutes=None if overdue is None else round(overdue, 1),
        acknowledged=d.acknowledged, actions_taken=len(d.actions), times_opened=d.times_opened,
        warnings_ignored=d.warnings_ignored, prior_misses=d.prior_misses, reason=reason,
        facts=facts, report_text=text, created_at=now,
    )
    db.add(report)
    db.flush()  # sessions don't autoflush: the next report's prior_misses must see this one

    who = d.officer.name if d.officer else "No officer"
    late = f", {fmt_minutes(overdue)} late" if overdue is not None else ""
    late_paren = f" ({fmt_minutes(overdue)} late)" if overdue is not None else ""
    if sent_to and kind == KIND_BREACH:
        notify(db, sent_to.id,
               f"MISSED DEADLINE on {c.ack_no}: {who} did not act in time{late}. "
               f"The case is now yours. Full report on the case page.", c.id, channel="inapp")
    elif sent_to:
        notify(db, sent_to.id,
               f"CITIZEN ESCALATION on {c.ack_no}: the citizen asked for a senior officer while "
               f"{who} had the case. The case is now yours. Full report on the case page.",
               c.id, channel="inapp")
    if d.officer and kind == KIND_BREACH:
        notify(db, d.officer.id,
               f"Recorded against you: {c.ack_no} was escalated to {LEVEL_LABEL[Level(c.level)]} "
               f"because its deadline passed{late_paren}. "
               f"Missed deadlines on record: {miss}.",
               c.id, channel="inapp")
    return report
