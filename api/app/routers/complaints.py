"""Citizen side: file, track, reply to info requests, request escalation."""

from datetime import UTC

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.ai import classifier, extractor
from app.ai.taxonomy import SUB_TO_CATEGORY
from app.auth import require_roles
from app.clock import utcnow
from app.db import get_db
from app.domain import cases
from app.enums import Role
from app.models import Complaint, Evidence, User
from app.rate_limit import complaint_limit
from app.routers.errors import domain_errors
from app.schemas import ComplaintCreate, ComplaintOut, EscalationRequest, InfoReply
from app.station_routing import choose_station
from app.validation import PathId
from app.views import citizen_complaint

router = APIRouter(prefix="/complaints", tags=["complaints"])
citizen_only = require_roles(Role.CITIZEN)


def _own_complaint(db: Session, complaint_id: PathId, user: User) -> Complaint:
    c = db.get(Complaint, complaint_id)
    if c is None or c.citizen_id != user.id:
        raise HTTPException(404, "complaint not found")
    return c


@router.post("", response_model=ComplaintOut, status_code=201, dependencies=[Depends(complaint_limit)])
async def create_complaint(
    body: ComplaintCreate, db: Session = Depends(get_db), user: User = Depends(citizen_only)
):
    evidence = []
    if body.evidence_ids:
        evidence = list(db.scalars(select(Evidence).where(Evidence.id.in_(body.evidence_ids))
                                   .with_for_update()))
        if len(evidence) != len(set(body.evidence_ids)) or any(
            ev.uploaded_by_id != user.id or ev.complaint_id is not None for ev in evidence
        ):
            raise HTTPException(404, "Evidence not found or already attached")
    if body.subcategory and body.subcategory in SUB_TO_CATEGORY:
        ai = None
        category, subcategory = SUB_TO_CATEGORY[body.subcategory], body.subcategory
        confidence, summary = body.ai_confidence or 0.0, None
    else:
        ai = await run_in_threadpool(classifier.classify, body.narrative)
        category, subcategory = ai["category"], ai["subcategory"]
        confidence, summary = ai["confidence"], ai["summary_en"]

    amount = body.amount_lost or (ai and ai.get("amount_lost")) or 0.0
    entities = {(e.type.value, extractor.normalise(e.type, e.value)) for e in body.entities}
    entities |= set(extractor.extract_entities(body.narrative))

    station_id = choose_station(db, user, station_id=body.station_id,
                                district_id=body.district_id, pincode=body.pincode)

    now = utcnow()
    transaction_at = body.transaction_at
    if transaction_at is not None and transaction_at.tzinfo is not None:
        transaction_at = transaction_at.astimezone(UTC).replace(tzinfo=None)

    c = cases.create_complaint(
        db, user, narrative=body.narrative, language=body.language, category=category,
        subcategory=subcategory, ai_confidence=confidence, ai_summary=summary,
        category_overridden=body.category_overridden, amount_lost=float(amount),
        transaction_at=transaction_at, station_id=station_id, entities=sorted(entities), now=now,
    )
    for ev in evidence:
        ev.complaint_id = c.id
    db.commit()
    db.refresh(c)
    return citizen_complaint(db, c, now)


@router.get("", response_model=list[ComplaintOut])
def my_complaints(db: Session = Depends(get_db), user: User = Depends(citizen_only)):
    now = utcnow()
    rows = db.scalars(
        select(Complaint).where(Complaint.citizen_id == user.id).order_by(Complaint.id.desc())
    ).all()
    return [citizen_complaint(db, c, now) for c in rows]


@router.get("/{complaint_id}", response_model=ComplaintOut)
def get_complaint(complaint_id: PathId, db: Session = Depends(get_db),
                  user: User = Depends(citizen_only)):
    """D1-D3: tracker with step timeline, SLA countdown and escalation history."""
    return citizen_complaint(db, _own_complaint(db, complaint_id, user), utcnow())


@router.post("/{complaint_id}/info", response_model=ComplaintOut)
def provide_info(complaint_id: PathId, body: InfoReply, db: Session = Depends(get_db),
                 user: User = Depends(citizen_only)):
    c = _own_complaint(db, complaint_id, user)
    now = utcnow()
    domain_errors(lambda: cases.citizen_provides_info(db, c, user, body.note, now))
    db.commit()
    return citizen_complaint(db, c, now)


@router.post("/{complaint_id}/escalate", response_model=ComplaintOut)
def request_escalation(complaint_id: PathId, body: EscalationRequest,
                       db: Session = Depends(get_db), user: User = Depends(citizen_only)):
    """D5 / rule 6: citizen-triggered escalation, once per level, with a reason."""
    c = _own_complaint(db, complaint_id, user)
    now = utcnow()
    domain_errors(lambda: cases.citizen_request_escalation(db, c, user, body.reason, now))
    db.commit()
    return citizen_complaint(db, c, now)
