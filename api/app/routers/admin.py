"""Demo controls: compress SLA time and trigger an escalation scan on demand."""

from dataclasses import asdict

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.clock import runtime, utcnow
from app.db import get_db
from app.domain import escalation
from app.enums import Role
from app.schemas import DemoMode, ScanOut
from app.worker import reschedule

router = APIRouter(prefix="/admin", tags=["admin"],
                   dependencies=[Depends(require_roles(Role.I4C_ADMIN))])


@router.get("/demo-mode", response_model=DemoMode)
def get_demo_mode():
    return DemoMode(enabled=runtime.demo_mode, seconds_per_hour=runtime.demo_seconds_per_hour)


@router.put("/demo-mode", response_model=DemoMode)
def set_demo_mode(body: DemoMode):
    """Hours become seconds. Only affects SLA clocks started after the switch."""
    runtime.demo_mode = body.enabled
    runtime.demo_seconds_per_hour = body.seconds_per_hour
    reschedule()
    return body


@router.post("/escalation/scan", response_model=ScanOut)
def run_scan(db: Session = Depends(get_db)):
    return asdict(escalation.scan(db, utcnow()))
