"""B2/B3/B4 simulated bank holds and 1930 callback requests."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.clock import utcnow
from app.db import get_db
from app.domain.cases import _event
from app.domain.notify import notify
from app.enums import ActionCode, Role
from app.models import BankHoldRequest, CallbackRequest, Complaint, User
from app.routers.complaints import _own_complaint
from app.validation import PathId

router = APIRouter(tags=["golden-hour-bank-simulation"])


class HoldCreate(BaseModel):
    victim_bank: str = Field(min_length=2, max_length=120)


class HoldOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    complaint_id: int
    victim_bank: str
    amount: float
    utr: str | None
    suspect_identifier: str | None
    status: str
    created_at: datetime
    updated_at: datetime


class HoldUpdate(BaseModel):
    status: Literal["received", "on_hold", "rejected"]
    note: str = Field(min_length=3, max_length=1000)


class CallbackCreate(BaseModel):
    phone: str | None = Field(None, pattern=r"^\+?[0-9]{10,15}$")
    preferred_time: str | None = Field(None, max_length=100)


@router.post("/complaints/{complaint_id}/bank-hold", response_model=HoldOut, status_code=201)
def request_hold(
    complaint_id: PathId,
    body: HoldCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.CITIZEN)),
):
    c = _own_complaint(db, complaint_id, user)
    if not c.golden_hour or c.status == "closed":
        raise HTTPException(409, "Bank hold requires an open Golden Hour complaint")
    existing = db.scalar(select(BankHoldRequest).where(BankHoldRequest.complaint_id == c.id))
    if existing:
        return existing
    hold = BankHoldRequest(
        complaint_id=c.id,
        victim_bank=body.victim_bank,
        amount=c.amount_lost,
        utr=next((e.value for e in c.entities if e.type == "txn_id"), None),
        suspect_identifier=next(
            (e.value for e in c.entities if e.type in {"upi", "account"}), None
        ),
    )
    db.add(hold)
    _event(
        db,
        c,
        ActionCode.BANK_HOLD_UPDATE,
        utcnow(),
        actor_id=user.id,
        note=f"Simulated hold request sent to {body.victim_bank}",
    )
    notify(
        db, user.id, "Demo simulation: bank hold request sent. Call 1930 for real assistance.", c.id
    )
    db.commit()
    return hold


@router.get("/bank/requests", response_model=list[HoldOut])
def bank_queue(db: Session = Depends(get_db), user: User = Depends(require_roles(Role.BANK))):
    return list(db.scalars(select(BankHoldRequest).order_by(BankHoldRequest.created_at.desc())))


@router.post("/bank/requests/{request_id}/status", response_model=HoldOut)
def update_hold(
    request_id: PathId,
    body: HoldUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.BANK)),
):
    hold = db.scalar(
        select(BankHoldRequest).where(BankHoldRequest.id == request_id).with_for_update()
    )
    if hold is None:
        raise HTTPException(404, "Hold request not found")
    allowed = {"sent": {"received", "rejected"}, "received": {"on_hold", "rejected"}}
    if body.status not in allowed.get(hold.status, set()):
        raise HTTPException(409, "Invalid bank hold status transition")
    hold.status = body.status
    c = db.get(Complaint, hold.complaint_id)
    _event(
        db,
        c,
        ActionCode.BANK_HOLD_UPDATE,
        utcnow(),
        actor_id=user.id,
        note=f"Simulated bank hold {body.status}: {body.note}",
    )
    notify(
        db,
        c.citizen_id,
        f"Demo simulation: {hold.victim_bank} hold for Rs {hold.amount:,.2f} is {body.status}.",
        c.id,
    )
    db.commit()
    return hold


@router.post("/complaints/{complaint_id}/callback", status_code=201)
def callback(
    complaint_id: PathId,
    body: CallbackCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.CITIZEN)),
):
    c = _own_complaint(db, complaint_id, user)
    phone = body.phone or user.phone
    if not phone:
        raise HTTPException(422, "A callback phone number is required")
    row = CallbackRequest(complaint_id=c.id, phone=phone, preferred_time=body.preferred_time)
    db.add(row)
    notify(
        db, c.owner_id, f"Simulated 1930 callback requested for {c.ack_no}", c.id, channel="inapp"
    )
    db.commit()
    return {"id": row.id, "status": "requested", "simulated": True}
