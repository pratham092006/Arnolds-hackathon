"""Case service: every mutation of a complaint goes through here.

Each function changes the complaint, appends case_events and queues notifications, but does
NOT commit. Callers (routers, the escalation worker) own the transaction.
"""

import secrets
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import mailer
from app.clock import policy_days, runtime
from app.config import settings
from app.domain import accountability, sla
from app.domain.notify import notify
from app.domain.routing import in_jurisdiction, owner_label, resolve_owner
from app.domain.state_machine import OFFICER_ACTIONS, next_status
from app.enums import (
    CLOCK_RESET_ACTIONS,
    LEVEL_LABEL,
    PROGRESS_ACTIONS,
    ActionCode,
    Level,
    Role,
)
from app.models import CaseEvent, Complaint, ComplaintContributor, Entity, User

GOLDEN_HOUR_WINDOW = timedelta(hours=24)  # B1: money lost in the last 24 hours
UNDER_REVIEW_LIMIT = 3  # rule 2
STALL_DAYS = 7  # rule 6
REMINDER_DAYS = (1, 3, 6)  # rule 3
AUTO_CLOSE_DAYS = 7

ROLE_RANK = {Role.IO: 0, Role.SHO: 1, Role.SP: 2, Role.STATE_NODAL: 3, Role.I4C_ADMIN: 4}


class PermissionDenied(PermissionError):
    pass


class RuleViolation(ValueError):
    pass


# ---------------------------------------------------------------- helpers


def _event(
    db: Session,
    c: Complaint,
    action: ActionCode,
    now: datetime,
    actor_id: int | None = None,
    note: str | None = None,
    from_status: str | None = None,
    from_level: int | None = None,
) -> CaseEvent:
    ev = CaseEvent(
        actor_id=actor_id,
        action_code=action,
        note=note,
        from_status=from_status,
        to_status=c.status,
        from_level=c.level if from_level is None else from_level,
        to_level=c.level,
        owner_id=c.owner_id,
        created_at=now,
    )
    c.events.append(ev)  # keeps the loaded timeline in sync; cascades the insert
    return ev


def _transition(db: Session, c: Complaint, action: ActionCode, now: datetime, **kw) -> CaseEvent:
    before = c.status
    c.status = next_status(before, action)
    return _event(db, c, action, now, from_status=before, **kw)


def _add_contributor(db: Session, c: Complaint, user_id: int | None) -> None:
    if user_id is None:
        return
    exists = db.scalar(
        select(ComplaintContributor.id).where(
            ComplaintContributor.complaint_id == c.id, ComplaintContributor.user_id == user_id
        )
    )
    if not exists:
        db.add(ComplaintContributor(complaint_id=c.id, user_id=user_id))
        # Sessions don't autoflush: flush so a second call in the same transaction (e.g. the
        # owner is also the supervisor reassigning) sees this row instead of violating UNIQUE.
        db.flush()


def is_contributor(db: Session, c: Complaint, user_id: int) -> bool:
    return bool(
        db.scalar(
            select(ComplaintContributor.id).where(
                ComplaintContributor.complaint_id == c.id, ComplaintContributor.user_id == user_id
            )
        )
    )


def can_act(db: Session, c: Complaint, officer: User) -> bool:
    """Owner, previous owners (contributors) and anyone at or above the case's level."""
    if officer.id == c.owner_id or is_contributor(db, c, officer.id):
        return True
    rank = ROLE_RANK.get(Role(officer.role))
    return rank is not None and 0 < rank and rank >= c.level and in_jurisdiction(db, c, officer)


def new_ack_no(now: datetime) -> str:
    return f"CS{now:%Y%m%d}{secrets.randbelow(10**6):06d}"


def is_golden_hour(amount_lost: float, transaction_at: datetime | None, now: datetime) -> bool:
    if amount_lost <= 0:
        return False
    if transaction_at is None:  # money lost, time unknown: treat as urgent
        return True
    return now - transaction_at <= GOLDEN_HOUR_WINDOW


# ---------------------------------------------------------------- citizen side


def create_complaint(
    db: Session,
    citizen: User,
    *,
    narrative: str,
    language: str,
    category: str,
    subcategory: str,
    ai_confidence: float,
    ai_summary: str | None,
    category_overridden: bool,
    amount_lost: float,
    transaction_at: datetime | None,
    station_id: int,
    entities: list[tuple[str, str]],
    now: datetime,
) -> Complaint:
    c = Complaint(
        ack_no=new_ack_no(now),
        citizen_id=citizen.id,
        narrative=narrative,
        language=language,
        category=category,
        subcategory=subcategory,
        ai_confidence=ai_confidence,
        ai_summary=ai_summary,
        category_overridden=category_overridden,
        amount_lost=amount_lost,
        transaction_at=transaction_at,
        golden_hour=is_golden_hour(amount_lost, transaction_at, now),
        station_id=station_id,
        status=None,
        level=Level.L0_STATION_IO,
        sla_started_at=now,
        last_progress_at=now,
        citizen_escalated_levels=[],
        breached_levels=[],
        created_at=now,
    )
    c.status = next_status(None, ActionCode.SUBMIT)
    db.add(c)
    db.flush()
    _event(db, c, ActionCode.SUBMIT, now, actor_id=citizen.id)

    for etype, value in entities:
        db.add(Entity(complaint_id=c.id, type=etype, value=value))

    owner = resolve_owner(db, c, Level.L0_STATION_IO)
    c.owner_id = owner.id if owner else None
    sla.start_clock(db, c, now)
    _transition(db, c, ActionCode.AUTO_ASSIGN, now, note=owner_label(db, c))

    gh = " GOLDEN HOUR priority case." if c.golden_hour else ""
    notify(db, citizen.id, f"Complaint {c.ack_no} registered and assigned to "
           f"{owner_label(db, c)}.{gh}", c.id)
    notify(db, c.owner_id, f"New case {c.ack_no} ({c.subcategory}).{gh}", c.id, channel="inapp")
    return c


def citizen_provides_info(db: Session, c: Complaint, citizen: User, note: str, now: datetime):
    if c.citizen_id != citizen.id:
        raise PermissionDenied("not your complaint")
    _transition(db, c, ActionCode.INFO_PROVIDED, now, actor_id=citizen.id, note=note)
    # Resume the paused clock with the time that was left (rule 3).
    remaining = c.paused_remaining_seconds
    c.paused, c.paused_at, c.paused_remaining_seconds, c.reminders_sent = False, None, None, 0
    if remaining is not None:
        c.sla_started_at = now
        c.sla_due_at = now + timedelta(seconds=max(remaining, 0))
        c.sla_warned_pct = 0
    else:
        sla.start_clock(db, c, now)
    notify(db, c.owner_id, f"Citizen replied on {c.ack_no}.", c.id, channel="inapp")


def citizen_request_escalation(
    db: Session, c: Complaint, citizen: User, reason: str, now: datetime
) -> None:
    """Rule 6: after a breach, or 7 days with no visible progress; once per level; reason."""
    if c.citizen_id != citizen.id:
        raise PermissionDenied("not your complaint")
    if not reason or len(reason.strip()) < 5:
        raise RuleViolation("a reason is required")
    if c.level in (c.citizen_escalated_levels or []):
        raise RuleViolation("you already requested escalation at this level")
    if c.level >= Level.L4_I4C:
        raise RuleViolation("the case is already at the highest level")
    breached_now = c.sla_due_at is not None and not c.paused and now >= c.sla_due_at
    stalled = now - c.last_progress_at >= policy_days(STALL_DAYS)
    if not (breached_now or c.breached_levels or stalled):
        raise RuleViolation("escalation is available after an SLA breach or 7 days without progress")
    c.citizen_escalated_levels = [*(c.citizen_escalated_levels or []), c.level]
    escalate(db, c, now, reason=f"Citizen requested escalation: {reason.strip()}",
             action=ActionCode.CITIZEN_ESCALATION, actor_id=citizen.id)


# ---------------------------------------------------------------- officer side


def officer_action(
    db: Session, c: Complaint, officer: User, action: ActionCode, note: str, now: datetime
) -> CaseEvent:
    if action not in OFFICER_ACTIONS:
        raise RuleViolation(f"{action} is not an officer action")
    if not can_act(db, c, officer):
        raise PermissionDenied("you are not on this case")
    if not note or len(note.strip()) < 3:
        raise RuleViolation("an action needs a note")  # rule 1

    ev = _transition(db, c, action, now, actor_id=officer.id, note=note.strip())

    if action == ActionCode.ACKNOWLEDGE:
        c.acknowledged = True

    # Rule 2: the same action code cannot reset the clock twice in a row.
    if action in CLOCK_RESET_ACTIONS:
        if action == c.last_reset_action:
            _event(db, c, ActionCode.GAMING_ALERT, now, actor_id=officer.id,
                   note=f"Repeated '{action}' did not reset the SLA clock")
        else:
            c.last_reset_action = action
            sla.start_clock(db, c, now)

    if action == ActionCode.UNDER_REVIEW:
        c.under_review_streak += 1
        if c.under_review_streak > UNDER_REVIEW_LIMIT:
            _event(db, c, ActionCode.GAMING_ALERT, now, actor_id=officer.id,
                   note=f"{c.under_review_streak} 'under review' notes with no progress")
            _notify_supervisor(db, c, f"{c.ack_no}: {c.under_review_streak} 'under review' "
                               "notes with no progress.")
    elif action in PROGRESS_ACTIONS or action in (ActionCode.CLOSE, ActionCode.INFO_REQUESTED):
        c.under_review_streak = 0
        c.last_progress_at = now

    if action == ActionCode.INFO_REQUESTED:  # rule 3: pause the clock
        c.paused, c.paused_at, c.reminders_sent = True, now, 0
        c.paused_remaining_seconds = (
            (c.sla_due_at - now).total_seconds() if c.sla_due_at else None
        )
    if action == ActionCode.CLOSE:
        c.sla_due_at = None

    notify(db, c.citizen_id, _citizen_message(c, action, note), c.id)
    return ev


def assign_io(
    db: Session, c: Complaint, supervisor: User, io: User, note: str, now: datetime
) -> None:
    """Rule 7: a higher level assigns a new IO; the case returns to L0 with a fresh SLA."""
    if Role(supervisor.role) not in ROLE_RANK or ROLE_RANK[Role(supervisor.role)] < 1:
        raise PermissionDenied("only supervisors can reassign")
    if not can_act(db, c, supervisor):
        raise PermissionDenied("you are not on this case")
    if io.role != Role.IO:
        raise RuleViolation("the assignee must be an investigating officer")
    if not note or len(note.strip()) < 3:
        raise RuleViolation("an action needs a note")
    from_level = c.level
    _add_contributor(db, c, c.owner_id)
    _add_contributor(db, c, supervisor.id)
    c.level, c.owner_id, c.acknowledged = Level.L0_STATION_IO, io.id, False
    c.station_id = io.station_id or c.station_id
    c.last_reset_action, c.under_review_streak = None, 0
    c.last_progress_at = now
    _transition(db, c, ActionCode.ASSIGN_IO, now, actor_id=supervisor.id, note=note.strip(),
                from_level=from_level)
    sla.start_clock(db, c, now)
    notify(db, io.id, f"You have been assigned {c.ack_no} by {supervisor.name}.", c.id, "inapp")
    notify(db, c.citizen_id, f"Your complaint {c.ack_no} has a new investigating officer.", c.id)


# ---------------------------------------------------------------- escalation


def escalate(
    db: Session,
    c: Complaint,
    now: datetime,
    *,
    reason: str,
    action: ActionCode = ActionCode.ESCALATED,
    actor_id: int | None = None,
    breach: bool = False,
) -> bool:
    """Move the case up one level. Returns False if it is already at L4."""
    if c.level >= Level.L4_I4C:
        return False
    prev_owner, from_level = c.owner_id, c.level
    draft = accountability.snapshot(db, c, now)  # before the owner changes

    if breach:  # rule 8: the breach is charged to the owner who missed it
        _event(db, c, ActionCode.SLA_BREACH, now, note=reason)
        c.breached_levels = [*(c.breached_levels or []), from_level]

    _add_contributor(db, c, prev_owner)  # rule 5
    c.level = from_level + 1
    owner = resolve_owner(db, c, c.level)
    c.owner_id = owner.id if owner else None
    c.last_reset_action = None
    c.under_review_streak = 0
    _transition(db, c, action, now, actor_id=actor_id, note=reason, from_level=from_level)
    sla.start_clock(db, c, now)

    label = LEVEL_LABEL[Level(c.level)]
    notify(db, c.citizen_id, f"Your complaint {c.ack_no} has been escalated to {label}. "
           f"Reason: {reason}", c.id)
    # The new owner and the officer who missed it are told by the report itself.
    kind = accountability.KIND_BREACH if breach else accountability.KIND_CITIZEN
    report = accountability.file_report(db, c, draft, now, kind=kind, reason=reason)
    if c.level >= Level.L2_DISTRICT_SP:
        _email_escalation(db, c, now, report.report_text)
    return True


def _email_escalation(db: Session, c: Complaint, now: datetime, report: str) -> None:
    """Real email when a case reaches District SP (L2) or above, with the missed-deadline
    report. No citizen PII leaves the system."""
    to = settings.l2_alert_email
    if not to:
        return
    owner = db.get(User, c.owner_id) if c.owner_id else None
    left = ""
    if c.sla_due_at is not None:
        mins = max(0, int((c.sla_due_at - now).total_seconds() // 60))
        left = f"{mins // 60} h {mins % 60} min" if not runtime.demo_mode else f"{mins} SLA-min (demo)"
    gh = "YES - money may still be recoverable" if c.golden_hour else "no"
    level = f"L{c.level} {LEVEL_LABEL[Level(c.level)]}"
    subject = (f"[Cyber Suraksha] Escalated to {level}: {c.ack_no}"
               f"{' - GOLDEN HOUR' if c.golden_hour else ''}")
    body = "\n".join([
        f"Complaint {c.ack_no} has been escalated to {level}.",
        "",
        f"Now owned by:  {owner.name if owner else 'unassigned'}",
        f"Golden Hour:   {gh}",
        f"Time to act:   {left or 'n/a'}",
        f"Open the case: {settings.web_base_url.rstrip('/')}/officer/cases/{c.id}",
        "",
        report,
        "",
        "Citizen details are only visible in the officer console.",
        "Cyber Suraksha 2.0 (hackathon demo, not an official government service)",
    ])
    mailer.queue_email(db, to, subject, body)


def _notify_supervisor(db: Session, c: Complaint, message: str) -> None:
    if c.level >= Level.L4_I4C:
        return
    sup = resolve_owner(db, c, c.level + 1)
    if sup:
        notify(db, sup.id, message, c.id, channel="inapp")


def _citizen_message(c: Complaint, action: ActionCode, note: str) -> str:
    text = {
        ActionCode.ACKNOWLEDGE: "has been acknowledged by the investigating officer",
        ActionCode.BANK_CONTACTED: "update: the bank has been contacted",
        ActionCode.FIR_REGISTERED: "update: an FIR has been registered",
        ActionCode.SUSPECT_ACCOUNT_FROZEN: "update: the suspect account has been frozen",
        ActionCode.UNDER_REVIEW: "is under review",
        ActionCode.ACTION_TAKEN: "update: action has been taken",
        ActionCode.INFO_REQUESTED: f"needs more information from you: {note}",
        ActionCode.CLOSE: "has been closed. Please rate the resolution",
    }[action]
    return f"Your complaint {c.ack_no} {text}."

