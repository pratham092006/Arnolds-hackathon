"""Demo controls: compress SLA time and trigger an escalation scan on demand."""

from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.clock import runtime, utcnow
from app.db import get_db
from app.domain import escalation, sla
from app.enums import Role
from app.models import Complaint
from app.routers.errors import domain_errors
from app.schemas import DemoMode, FastForwardIn, FastForwardOut, ScanOut
from app.worker import reschedule

router = APIRouter(prefix="/admin", tags=["admin"],
                   dependencies=[Depends(require_roles(Role.I4C_ADMIN))])


@router.get("/demo-mode", response_model=DemoMode)
def get_demo_mode():
    return DemoMode(enabled=runtime.demo_mode, seconds_per_hour=runtime.demo_seconds_per_hour)


@router.put("/demo-mode", response_model=DemoMode)
def set_demo_mode(body: DemoMode, db: Session = Depends(get_db)):
    """Hours become seconds. Clocks already running are re-timed, keeping the share used."""
    runtime.demo_mode = body.enabled
    runtime.demo_seconds_per_hour = body.seconds_per_hour
    sla.rescale_open_clocks(db, utcnow())
    db.commit()
    reschedule()
    return body


@router.post("/escalation/scan", response_model=ScanOut)
def run_scan(db: Session = Depends(get_db)):
    return asdict(escalation.scan(db, utcnow()))


@router.post("/escalation/fast-forward", response_model=FastForwardOut)
def fast_forward(body: FastForwardIn, db: Session = Depends(get_db)):
    """Demo: breach one case's SLA now so judges see the escalation without waiting."""
    c = db.scalars(select(Complaint).where(Complaint.ack_no == body.ack_no.strip())).first()
    if c is None:
        raise HTTPException(404, "No complaint with that acknowledgement number")
    from_level = c.level
    domain_errors(lambda: escalation.fast_forward(db, c, utcnow()))
    db.commit()
    return FastForwardOut(complaint_id=c.id, ack_no=c.ack_no, from_level=from_level, level=c.level)
