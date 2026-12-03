"""Officer and supervisor side: queue (E1), case view (E2), escalation queue (E3)."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.ai.taxonomy import LABELS
from app.auth import require_roles
from app.clock import utcnow
from app.db import get_db
from app.domain import cases
from app.domain.routing import in_jurisdiction, jurisdiction_filter
from app.enums import (
    LEVEL_LABEL,
    OFFICER_ROLES,
    SUPERVISOR_ROLES,
    ActionCode,
    Level,
    Role,
    Status,
)
from app.models import Complaint, District, EscalationReport, Station, User
from app.routers.errors import domain_errors
from app.schemas import (
    AccountabilityOut,
    AssignRequest,
    EscalationQueueItem,
    OfficerAccountability,
    OfficerActionRequest,
    OfficerCaseOut,
    OfficerOut,
    QueueItem,
)
from app.validation import MAX_DATABASE_ID, PathId
from app.views import officer_case, queue_item, report_out, sla_out, user_out

router = APIRouter(tags=["officer"])
officer_only = require_roles(*OFFICER_ROLES)
supervisor_only = require_roles(*SUPERVISOR_ROLES)

# Golden Hour first, then the nearest deadline; cases with no deadline last.
_PRIORITY = (Complaint.golden_hour.desc(), Complaint.sla_due_at.is_(None),
             Complaint.sla_due_at.asc(), Complaint.id)


def _readable_case(db: Session, complaint_id: PathId, officer: User) -> Complaint:
    c = db.get(Complaint, complaint_id)
    if c is None or not (cases.can_act(db, c, officer) or in_jurisdiction(db, c, officer)):
        raise HTTPException(404, "case not found")
    return c


@router.get("/officer/queue", response_model=list[QueueItem])
def my_queue(scope: Literal["mine", "area"] = "mine", db: Session = Depends(get_db),
             officer: User = Depends(officer_only)):
    """E1. `mine`: open cases this officer owns. `area`: every open case in their jurisdiction
    (station for IO/SHO, district for SP, state for nodal, all for I4C), own cases first.
    Seeing a case is not acting on it: actions still need cases.can_act."""
    now = utcnow()
    mine = Complaint.owner_id == officer.id
    rows = db.scalars(
        select(Complaint)
        .where(mine if scope == "mine" else (mine | jurisdiction_filter(officer)),
               Complaint.status != Status.CLOSED)
        .order_by(mine.desc(), *_PRIORITY)
    ).all()
    return [queue_item(db, c, now, officer) for c in rows]


@router.get("/officer/cases/{complaint_id}", response_model=OfficerCaseOut)
def case_view(complaint_id: PathId, db: Session = Depends(get_db),
              officer: User = Depends(officer_only)):
    c = _readable_case(db, complaint_id, officer)
    now = utcnow()
    # E5: every view is logged. A view never resets the SLA clock (rule 1).
    cases._event(db, c, ActionCode.VIEW, now, actor_id=officer.id)
    db.commit()
    return officer_case(db, c, now)


@router.post("/officer/cases/{complaint_id}/actions", response_model=OfficerCaseOut)
def case_action(complaint_id: PathId, body: OfficerActionRequest, db: Session = Depends(get_db),
                officer: User = Depends(officer_only)):
    c = _readable_case(db, complaint_id, officer)
    now = utcnow()
    domain_errors(lambda: cases.officer_action(db, c, officer, body.action_code, body.note, now))
    db.commit()
    return officer_case(db, c, now)


@router.post("/officer/cases/{complaint_id}/assign", response_model=OfficerCaseOut)
def assign_new_io(complaint_id: PathId, body: AssignRequest, db: Session = Depends(get_db),
                  supervisor: User = Depends(supervisor_only)):
    """Rule 7: de-escalation. A supervisor assigns a fresh IO; the case returns to L0."""
    c = _readable_case(db, complaint_id, supervisor)
    io = db.get(User, body.io_id)
    if io is None:
        raise HTTPException(404, "officer not found")
    now = utcnow()
    domain_errors(lambda: cases.assign_io(db, c, supervisor, io, body.note, now))
    db.commit()
    return officer_case(db, c, now)


@router.get("/supervisor/escalations", response_model=list[EscalationQueueItem])
def escalation_queue(db: Session = Depends(get_db), sup: User = Depends(supervisor_only)):
    """E3: escalated or breaching cases in the supervisor's area."""
    now = utcnow()
    breaching = and_(Complaint.sla_due_at.is_not(None), Complaint.sla_due_at <= now,
                     Complaint.paused.is_(False))
    rows = db.scalars(
        select(Complaint)
        .where(jurisdiction_filter(sup), Complaint.status != Status.CLOSED,
               (Complaint.level >= Level.L1_SHO) | breaching)
        .order_by(*_PRIORITY)
    ).all()

    out = []
    for c in rows:
        events = list(c.events)
        breach_owner_ids = [e.owner_id for e in events
                            if e.action_code == ActionCode.SLA_BREACH and e.owner_id]
        names = dict(db.execute(
            select(User.id, User.name).where(User.id.in_(breach_owner_ids))).all())
        esc = [e for e in events
               if e.action_code in (ActionCode.ESCALATED, ActionCode.CITIZEN_ESCALATION)]
        owner = db.get(User, c.owner_id) if c.owner_id else None
        out.append(EscalationQueueItem(
            id=c.id, ack_no=c.ack_no, subcategory_label=LABELS.get(c.subcategory, c.subcategory),
            golden_hour=c.golden_hour, level=c.level, level_label=LEVEL_LABEL[Level(c.level)],
            owner_name=owner.name if owner else None,
            breached_by=[names[i] for i in breach_owner_ids if i in names],
            escalated_at=esc[-1].created_at if esc else None,
            open_for_hours=round((now - c.created_at).total_seconds() / 3600, 2),
            sla=sla_out(c, now),
        ))
    return out


@router.get("/supervisor/accountability", response_model=AccountabilityOut)
def accountability(db: Session = Depends(get_db), sup: User = Depends(supervisor_only)):
    """Rule 8: missed deadlines per officer, from the reports filed on each escalation.

    Scoped to cases in the supervisor's area (station, district, state; I4C sees all).
    """
    reports = db.scalars(
        select(EscalationReport)
        .join(Complaint, EscalationReport.complaint_id == Complaint.id)
        .where(jurisdiction_filter(sup))
        .order_by(EscalationReport.created_at.desc(), EscalationReport.id.desc())
    ).all()

    per: dict[int, OfficerAccountability] = {}
    for r in reports:
        if r.failed_officer_id is None:
            continue
        f = (r.facts or {}).get("failed_officer") or {}
        row = per.get(r.failed_officer_id)
        if row is None:
            row = per[r.failed_officer_id] = OfficerAccountability(
                officer_id=r.failed_officer_id, name=f.get("name", ""), role=f.get("role", ""),
                station=f.get("station"), missed_deadlines=0, citizen_escalations=0,
                golden_hour_misses=0, worst_overdue_minutes=None, last_miss_at=None)
        if r.kind == "sla_breach":
            row.missed_deadlines += 1
            row.golden_hour_misses += bool((r.facts or {}).get("golden_hour"))
            row.last_miss_at = max(filter(None, [row.last_miss_at, r.created_at]))
        else:
            row.citizen_escalations += 1
        if r.overdue_minutes is not None:
            row.worst_overdue_minutes = max(row.worst_overdue_minutes or 0, r.overdue_minutes)

    officers = sorted(per.values(), key=lambda o: (-o.missed_deadlines,
                                                   -o.golden_hour_misses, o.name))
    return AccountabilityOut(officers=officers, reports=[report_out(r) for r in reports[:50]])


def _stations_in_area(sup: User):
    role = Role(sup.role)
    q = select(Station.id)
    if role == Role.SHO:
        return q.where(Station.id == sup.station_id)
    if role == Role.SP:
        return q.where(Station.district_id == sup.district_id)
    if role == Role.STATE_NODAL:
        return q.join(District, Station.district_id == District.id).where(
            District.state_id == sup.state_id)
    return q  # I4C: everywhere


@router.get("/officer/officers", response_model=list[OfficerOut])
def officers_in_area(station_id: int | None = Query(None, ge=1, le=MAX_DATABASE_ID), db: Session = Depends(get_db),
                     sup: User = Depends(supervisor_only)):
    """Investigating officers a supervisor may assign (rule 7), least loaded first."""
    open_cases = (
        select(func.count(Complaint.id))
        .where(Complaint.owner_id == User.id, Complaint.status != Status.CLOSED)
        .correlate(User)
        .scalar_subquery()
    )
    q = (select(User, open_cases, Station.name)
         .join(Station, User.station_id == Station.id)
         .where(User.role == Role.IO, User.station_id.in_(_stations_in_area(sup))))
    if station_id is not None:
        q = q.where(User.station_id == station_id)
    rows = db.execute(q.order_by(open_cases, User.id)).all()
    return [OfficerOut(**user_out(u).model_dump(), station_name=name, open_cases=n)
            for u, n, name in rows]
