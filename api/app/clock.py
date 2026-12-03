"""Time helpers. All datetimes are naive UTC so SQLite and Postgres behave the same.

Demo mode compresses SLA time: one SLA hour lasts `demo_seconds_per_hour` real seconds, so
judges can watch a case climb L0 -> L2 live.
"""

from datetime import UTC, datetime, timedelta

from app.config import settings


class _Runtime:
    demo_mode: bool = settings.demo_mode
    demo_seconds_per_hour: float = settings.demo_seconds_per_hour


runtime = _Runtime()


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def sla_delta(minutes: float) -> timedelta:
    """Real wall-clock duration of an SLA expressed in policy minutes."""
    if runtime.demo_mode:
        return timedelta(seconds=minutes / 60 * runtime.demo_seconds_per_hour)
    return timedelta(minutes=minutes)


def policy_days(days: float) -> timedelta:
    """Citizen-reminder and auto-close windows also compress in demo mode."""
    return sla_delta(days * 24 * 60)
