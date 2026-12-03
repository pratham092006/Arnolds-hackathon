"""Officer and supervisor side: queue (E1), case view (E2), escalation queue (E3)."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.ai.taxonomy import LABELS
from app.auth import require_roles
from app.clock import utcnow
from app.db import get_db
from app.domain import cases
from app.domain.routing import in_jurisdiction, jurisdiction_filter
from app.enums import LEVEL_LABEL, OFFICER_ROLES, SUPERVISOR_ROLES, ActionCode, Level, Status
from app.models import Complaint, User
from app.routers.errors import domain_errors
from app.schemas import (
    AssignRequest,
    EscalationQueueItem,
    OfficerActionRequest,
    OfficerCaseOut,
    QueueItem,
)
from app.views import officer_case, queue_item, sla_out

router = APIRouter(tags=["officer"])
officer_only = require_roles(*OFFICER_ROLES)
supervisor_only = require_roles(*SUPERVISOR_ROLES)

# Golden Hour first, then the nearest deadline; cases with no deadline last.
_PRIORITY = (Complaint.golden_hour.desc(), Complaint.sla_due_at.is_(None),
             Complaint.sla_due_at.asc(), Complaint.id)


def _readable_case(db: Session, complaint_id: int, officer: User) -> Complaint:
    c = db.get(Complaint, complaint_id)
    if c is None or not (cases.can_act(db, c, officer) or in_jurisdiction(db, c, officer)):
        raise HTTPException(404, "case not found")
    return c


@router.get("/officer/queue", response_model=list[QueueItem])
def my_queue(db: Session = Depends(get_db), officer: User = Depends(officer_only)):
    now = utcnow()
    rows = db.scalars(
        select(Complaint)
        .where(Complaint.owner_id == officer.id, Complaint.status != Status.CLOSED)
        .order_by(*_PRIORITY)
    ).all()
    return [queue_item(db, c, now) for c in rows]


@router.get("/officer/cases/{complaint_id}", response_model=OfficerCaseOut)
def case_view(complaint_id: int, db: Session = Depends(get_db),
              officer: User = Depends(officer_only)):
    c = _readable_case(db, complaint_id, officer)
    now = utcnow()
    # E5: every view is logged. A view never resets the SLA clock (rule 1).
    cases._event(db, c, ActionCode.VIEW, now, actor_id=officer.id)
    db.commit()
    return officer_case(db, c, now)


@router.post("/officer/cases/{complaint_id}/actions", response_model=OfficerCaseOut)
def case_action(complaint_id: int, body: OfficerActionRequest, db: Session = Depends(get_db),
                officer: User = Depends(officer_only)):
    c = _readable_case(db, complaint_id, officer)
    now = utcnow()
    domain_errors(lambda: cases.officer_action(db, c, officer, body.action_code, body.note, now))
    db.commit()
    return officer_case(db, c, now)


@router.post("/officer/cases/{complaint_id}/assign", response_model=OfficerCaseOut)
def assign_new_io(complaint_id: int, body: AssignRequest, db: Session = Depends(get_db),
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

