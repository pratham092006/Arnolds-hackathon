"""C4 suspect reporting, D6 resolution feedback, F1/F2 anonymous aggregates."""

import threading
import time
from collections import Counter
from datetime import timedelta
from statistics import median

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.extractor import normalise
from app.ai.taxonomy import LABELS
from app.auth import current_user, require_roles
from app.clock import utcnow
from app.db import get_db
from app.domain import cases
from app.domain.notify import notify
from app.domain.routing import resolve_owner
from app.enums import CLOCK_RESET_ACTIONS, ActionCode, EntityType, Role
from app.models import Complaint, District, State, Station, Suspect, SuspectReport, User
from app.rate_limit import checker_limit
from app.routers.complaints import _own_complaint
from app.validation import PathId

router = APIRouter(tags=["suspect-reports-feedback-transparency"])


class ReportInput(BaseModel):
    type: EntityType
    value: str = Field(min_length=2, max_length=255)
    note: str | None = Field(None, max_length=1000)


class ReportOut(BaseModel):
    type: str
    value: str
    report_count: int
    risk_score: float


@router.post("/checker/report", response_model=ReportOut, dependencies=[Depends(checker_limit)])
def report(body: ReportInput, db: Session = Depends(get_db), user: User = Depends(current_user)):
    value = normalise(body.type, body.value)
    if not value:
        raise HTTPException(422, "Identifier is empty")
    duplicate = db.scalar(
        select(SuspectReport).where(
            SuspectReport.user_id == user.id,
            SuspectReport.type == body.type,
            SuspectReport.value == value,
        )
    )
    if duplicate:
        raise HTTPException(409, "You already reported this identifier")
    suspect = db.scalar(
        select(Suspect).where(Suspect.type == body.type, Suspect.value == value).with_for_update()
    )
    if suspect is None:
        suspect = Suspect(type=body.type, value=value, report_count=0)
        db.add(suspect)
    suspect.report_count += 1
    suspect.last_seen = utcnow()
    suspect.risk_score = min(1, 0.3 + 0.05 * suspect.report_count)
    db.add(SuspectReport(user_id=user.id, type=body.type, value=value, note=body.note))
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "Report already recorded; retry to refresh") from exc
    return ReportOut(
        type=suspect.type,
        value=suspect.value,
        report_count=suspect.report_count,
        risk_score=suspect.risk_score,
    )


class FeedbackInput(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=2000)


@router.post("/complaints/{complaint_id}/feedback")
def feedback(
    complaint_id: PathId,
    body: FeedbackInput,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.CITIZEN)),
):
    c = _own_complaint(db, complaint_id, user)
    db.refresh(c, with_for_update=True)
    if c.status != "closed" or c.rating is not None:
        raise HTTPException(409, "Feedback requires a closed, unrated complaint")
    c.rating = body.rating
    action = ActionCode.LOW_RATING_REVIEW if body.rating <= 2 else ActionCode.FEEDBACK
    cases._event(
        db, c, action, utcnow(), actor_id=user.id, note=body.comment or f"Rating {body.rating}/5"
    )
    if body.rating <= 2:
        supervisor = resolve_owner(db, c, 1)
        notify(
            db,
            supervisor.id if supervisor else None,
            f"Review requested: {c.ack_no} received {body.rating}/5",
            c.id,
            channel="inapp",
        )
    db.commit()
    return {"rating": c.rating, "review_requested": body.rating <= 2}


_cache: dict[tuple, tuple[float, object]] = {}
_lock = threading.Lock()


def cached(db: Session, name: str, build):
    key = (db.get_bind(), name)
    with _lock:
        entry = _cache.get(key)
        if entry and time.monotonic() - entry[0] < 60:
            return entry[1]
    result = build()
    with _lock:
        if len(_cache) > 128:
            _cache.clear()
        _cache[key] = (time.monotonic(), result)
    return result


@router.get("/public/stats")
def stats(db: Session = Depends(get_db)):
    def build():
        result = []
        for state in db.scalars(select(State).order_by(State.id)):
            rows = list(
                db.scalars(
                    select(Complaint)
                    .join(Station, Complaint.station_id == Station.id)
                    .join(District, Station.district_id == District.id)
                    .where(District.state_id == state.id)
                )
            )
            responses, compliant, levels = [], 0, Counter()
            for c in rows:
                actions = [e.created_at for e in c.events if e.action_code in CLOCK_RESET_ACTIONS]
                if actions:
                    responses.append(max(0, (min(actions) - c.created_at).total_seconds() / 3600))
                compliant += not any(e.action_code == ActionCode.SLA_BREACH for e in c.events)
                levels.update(
                    e.to_level
                    for e in c.events
                    if e.action_code in {ActionCode.ESCALATED, ActionCode.CITIZEN_ESCALATION}
                )
            result.append(
                {
                    "state": state.name,
                    "complaints": len(rows),
                    "median_first_response_hours": median(responses) if responses else None,
                    "sla_compliance_percent": round(100 * compliant / len(rows), 2)
                    if rows
                    else None,
                    "escalations_by_level": {str(i): levels[i] for i in range(1, 5)},
                }
            )
        return result

    return cached(db, "stats", build)


@router.get("/public/trends")
def trends(db: Session = Depends(get_db)):
    def build():
        counts = Counter(
            db.scalars(
                select(Complaint.subcategory).where(
                    Complaint.created_at >= utcnow() - timedelta(days=7)
                )
            )
        )
        tips = {
            "fake_kyc_fraud": "Open your bank's official app to check KYC requests.",
            "upi_fraud": "Receiving money never requires entering your UPI PIN.",
            "job_scam": "Verify the employer before paying any recruitment fee.",
        }
        return [
            {
                "subcategory": sub,
                "label": LABELS.get(sub, sub),
                "count": count,
                "prevention_tip": tips.get(
                    sub, "Verify requests independently through official channels."
                ),
            }
            for sub, count in counts.most_common(5)
        ]

    return cached(db, "trends", build)
