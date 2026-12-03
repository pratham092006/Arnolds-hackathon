"""SLA policy lookup. Values are our proposal (PRD SLA table) and can be overridden per level,
category and phase through the sla_policies table."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clock import sla_delta
from app.enums import Level, Status
from app.models import Complaint, SlaPolicy

H = 60  # minutes per hour

# (level, phase) -> (normal_minutes, golden_minutes); None = monitoring only, no deadline
DEFAULT_SLA: dict[tuple[int, str], tuple[int | None, int | None]] = {
    (Level.L0_STATION_IO, "ack"): (24 * H, 30),
    (Level.L0_STATION_IO, "action"): (72 * H, 2 * H),
    (Level.L1_SHO, "action"): (24 * H, 1 * H),
    (Level.L2_DISTRICT_SP, "action"): (48 * H, 2 * H),
    (Level.L3_STATE_NODAL, "action"): (72 * H, 4 * H),
    (Level.L4_I4C, "action"): (None, None),
}


def phase_for(complaint: Complaint) -> str:
    if complaint.level == Level.L0_STATION_IO and not complaint.acknowledged:
        return "ack"
    return "action"


def sla_minutes(db: Session, complaint: Complaint) -> int | None:
    phase = phase_for(complaint)
    rows = db.scalars(
        select(SlaPolicy).where(
            SlaPolicy.level == complaint.level,
            SlaPolicy.phase == phase,
            SlaPolicy.category.in_([complaint.category, "*"]),
        )
    ).all()
    # A category-specific row beats the "*" row.
    row = next((r for r in rows if r.category == complaint.category), None) or next(
        (r for r in rows if r.category == "*"), None
    )
    if row is not None:
        normal, golden = row.normal_minutes, row.golden_minutes
    else:
        normal, golden = DEFAULT_SLA[(complaint.level, phase)]
    return golden if complaint.golden_hour else normal


def start_clock(db: Session, complaint: Complaint, now: datetime) -> None:
    """Start a fresh SLA for the complaint's current owner."""
    minutes = sla_minutes(db, complaint)
    complaint.sla_started_at = now
    complaint.sla_due_at = None if minutes is None else now + sla_delta(minutes)
    complaint.sla_warned_pct = 0


def elapsed_pct(complaint: Complaint, now: datetime) -> float:
    if complaint.sla_due_at is None:
        return 0.0
    total = (complaint.sla_due_at - complaint.sla_started_at).total_seconds()
    if total <= 0:
        return 100.0
    return 100.0 * (now - complaint.sla_started_at).total_seconds() / total


def rescale_open_clocks(db: Session, now: datetime) -> int:
    """Re-time running SLA clocks after demo mode is switched, keeping the share already used.

    Without this, a case filed before demo mode was turned on keeps its real 30-minute (or
    24-hour) deadline. Returns how many clocks were changed.
    """
    rows = db.scalars(
        select(Complaint).where(
            Complaint.status != Status.CLOSED,
            Complaint.paused.is_(False),
            Complaint.sla_due_at.is_not(None),
            Complaint.sla_started_at.is_not(None),
        )
    ).all()
    for c in rows:
        minutes = sla_minutes(db, c)
        if minutes is None:
            continue
        used = min(max(elapsed_pct(c, now), 0.0), 100.0) / 100.0
        span = sla_delta(minutes)
        c.sla_started_at = now - span * used
        c.sla_due_at = c.sla_started_at + span
    return len(rows)
