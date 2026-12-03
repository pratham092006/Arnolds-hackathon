"""Build API response objects from ORM rows. Read-only; no mutations here."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.taxonomy import LABELS
from app.auth import mask_account, mask_phone
from app.domain import cases, sla
from app.domain.routing import owner_label
from app.enums import LEVEL_LABEL, ActionCode, EntityType, Level, Status
from app.models import (
    BankHoldRequest,
    CaseEvent,
    Complaint,
    ComplaintContributor,
    EscalationReport,
    User,
)
from app.schemas import (
    BankHoldSummary,
    CaseEventOut,
    ComplaintOut,
    EntityIO,
    EscalationReportOut,
    OfficerCaseOut,
    QueueItem,
    SlaOut,
    TimelineStep,
    UserOut,
)

STEPS = [
    (Status.SUBMITTED, "Submitted"),
    (Status.ASSIGNED, "Assigned"),
    (Status.UNDER_INVESTIGATION, "Under investigation"),
    (Status.ACTION_TAKEN, "Action taken"),
    (Status.CLOSED, "Closed"),
]
_STEP_INDEX = {s: i for i, (s, _) in enumerate(STEPS)}
ESCALATION_CODES = {ActionCode.ESCALATED, ActionCode.CITIZEN_ESCALATION, ActionCode.ASSIGN_IO,
                    ActionCode.SLA_BREACH}
# Internal events the citizen does not need on their timeline.
HIDDEN_FROM_CITIZEN = {ActionCode.VIEW, ActionCode.GAMING_ALERT, ActionCode.SLA_WARNING}


def sla_out(c: Complaint, now: datetime) -> SlaOut:
    left = None
    if c.paused:
        left = c.paused_remaining_seconds
    elif c.sla_due_at is not None:
        left = (c.sla_due_at - now).total_seconds()
    return SlaOut(
        due_at=None if c.paused else c.sla_due_at,
        seconds_left=left,
        paused=c.paused,
        breached=bool(left is not None and left <= 0 and not c.paused),
        phase=sla.phase_for(c),
        golden_hour=c.golden_hour,
    )


def _timeline(c: Complaint, events: list[CaseEvent]) -> list[TimelineStep]:
    first_at: dict[str, datetime] = {}
    for ev in events:
        if ev.to_status and ev.to_status not in first_at:
            first_at[ev.to_status] = ev.created_at
    # INFO_REQUESTED sits inside "Under investigation" on the citizen timeline.
    shown = Status.UNDER_INVESTIGATION if c.status == Status.INFO_REQUESTED else Status(c.status)
    cur = _STEP_INDEX[shown]
    return [
        TimelineStep(status=s, label=label, done=i <= cur, current=i == cur,
                     at=first_at.get(s) if i <= cur else None)
        for i, (s, label) in enumerate(STEPS)
    ]


def _events_out(db: Session, events: list[CaseEvent]) -> list[CaseEventOut]:
    actor_ids = {e.actor_id for e in events if e.actor_id}
    roles = dict(db.execute(select(User.id, User.role).where(User.id.in_(actor_ids))).all())
    return [
        CaseEventOut(
            id=e.id, action_code=e.action_code, note=e.note, actor_role=roles.get(e.actor_id),
            from_status=e.from_status, to_status=e.to_status, from_level=e.from_level,
            to_level=e.to_level, created_at=e.created_at,
        )
        for e in events
    ]


def _entities(c: Complaint, mask: bool) -> list[EntityIO]:
    out = []
    for e in c.entities:
        v = e.value
        if mask and e.type == EntityType.ACCOUNT:
            v = mask_account(v)
        out.append(EntityIO(type=e.type, value=v))
    return out


def can_request_escalation(c: Complaint, now: datetime) -> bool:
    if c.status in (Status.CLOSED, Status.INFO_REQUESTED) or c.level >= Level.L4_I4C:
        return False
    if c.level in (c.citizen_escalated_levels or []):
        return False
    breached_now = c.sla_due_at is not None and now >= c.sla_due_at
    stalled = now - c.last_progress_at >= cases.policy_days(cases.STALL_DAYS)
    return breached_now or bool(c.breached_levels) or stalled


def complaint_out(db: Session, c: Complaint, now: datetime, citizen_view: bool = True):
    hold = db.scalar(select(BankHoldRequest).where(BankHoldRequest.complaint_id == c.id))
    events = list(c.events)
    visible = [e for e in events if not (citizen_view and e.action_code in HIDDEN_FROM_CITIZEN)]
    return dict(
        bank_hold=BankHoldSummary(id=hold.id, status=hold.status, victim_bank=hold.victim_bank,
                                  amount=hold.amount) if hold else None,
        id=c.id, ack_no=c.ack_no, status=c.status, category=c.category,
        subcategory=c.subcategory, category_label=LABELS.get(c.category, c.category),
        subcategory_label=LABELS.get(c.subcategory, c.subcategory),
        ai_confidence=c.ai_confidence, ai_summary=c.ai_summary, amount_lost=c.amount_lost,
        golden_hour=c.golden_hour, transaction_at=c.transaction_at, level=c.level,
        level_label=LEVEL_LABEL[Level(c.level)], owner_label=owner_label(db, c),
        sla=sla_out(c, now), timeline=_timeline(c, events),
        escalation_history=_events_out(
            db, [e for e in events if e.action_code in ESCALATION_CODES]),
        events=_events_out(db, visible),
        entities=_entities(c, mask=not citizen_view),
        can_request_escalation=can_request_escalation(c, now),
        created_at=c.created_at,
    )


def citizen_complaint(db: Session, c: Complaint, now: datetime) -> ComplaintOut:
    return ComplaintOut(**complaint_out(db, c, now, citizen_view=True))


def user_out(u: User) -> UserOut:
    return UserOut(id=u.id, role=u.role, name=u.name, phone_masked=mask_phone(u.phone),
                   station_id=u.station_id, district_id=u.district_id, state_id=u.state_id)


def officer_case(db: Session, c: Complaint, now: datetime) -> OfficerCaseOut:
    citizen = db.get(User, c.citizen_id)
    owner = db.get(User, c.owner_id) if c.owner_id else None
    contributor_ids = db.scalars(
        select(ComplaintContributor.user_id).where(ComplaintContributor.complaint_id == c.id)
    ).all()
    contributors = [user_out(u) for u in db.scalars(
        select(User).where(User.id.in_(contributor_ids))).all()]
    return OfficerCaseOut(
        **complaint_out(db, c, now, citizen_view=False),
        narrative=c.narrative,
        citizen_name=citizen.name if citizen else "",
        citizen_phone_masked=mask_phone(citizen.phone if citizen else None),
        owner_id=c.owner_id,
        owner_name=owner.name if owner else None,
        contributors=contributors,
        escalation_reports=[report_out(r) for r in db.scalars(
            select(EscalationReport).where(EscalationReport.complaint_id == c.id)
            .order_by(EscalationReport.id)).all()],
    )


def report_out(r: EscalationReport) -> EscalationReportOut:
    """Built from the report's own snapshot, so it shows the officer as they were then."""
    f = r.facts or {}
    failed = f.get("failed_officer") or {}
    sent = f.get("sent_to") or {}
    return EscalationReportOut(
        id=r.id, complaint_id=r.complaint_id, ack_no=f.get("ack_no", ""), kind=r.kind,
        from_level=r.from_level, to_level=r.to_level,
        failed_officer_id=r.failed_officer_id, failed_officer_name=failed.get("name"),
        failed_officer_role=failed.get("role"), failed_officer_station=failed.get("station"),
        sent_to_id=r.sent_to_id, sent_to_name=sent.get("name"),
        assigned_at=r.assigned_at, sla_due_at=r.sla_due_at, overdue_minutes=r.overdue_minutes,
        acknowledged=r.acknowledged, actions_taken=r.actions_taken, times_opened=r.times_opened,
        warnings_ignored=r.warnings_ignored or [], prior_misses=r.prior_misses, reason=r.reason,
        golden_hour=bool(f.get("golden_hour")), amount_lost=float(f.get("amount_lost") or 0),
        report_text=r.report_text, created_at=r.created_at,
    )


def queue_item(db: Session, c: Complaint, now: datetime, viewer: User | None = None) -> QueueItem:
    citizen = db.get(User, c.citizen_id)
    owner = db.get(User, c.owner_id) if c.owner_id else None
    return QueueItem(
        id=c.id, ack_no=c.ack_no, status=c.status,
        subcategory_label=LABELS.get(c.subcategory, c.subcategory), amount_lost=c.amount_lost,
        golden_hour=c.golden_hour, level=c.level, sla=sla_out(c, now),
        citizen_phone_masked=mask_phone(citizen.phone if citizen else None),
        created_at=c.created_at,
        owner_id=c.owner_id, owner_name=owner.name if owner else None,
        mine=viewer is not None and c.owner_id == viewer.id,
    )
