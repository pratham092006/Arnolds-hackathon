"""APScheduler job running the escalation scan inside the API process (hackathon setup).
Production plan: Redis + Celery beat, same `escalation.scan` function."""

import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.clock import runtime, utcnow
from app.config import settings
from app.db import SessionLocal
from app.domain import escalation

log = logging.getLogger("worker")
scheduler = BackgroundScheduler(timezone="UTC")
JOB_ID = "escalation-scan"
DEMO_SCAN_SECONDS = 2


def run_scan() -> None:
    with SessionLocal() as db:
        result = escalation.scan(db, utcnow())
    if result.escalated or result.auto_closed:
        log.info("scan: %s", result)


def interval_seconds() -> int:
    return DEMO_SCAN_SECONDS if runtime.demo_mode else settings.escalation_scan_seconds


def start() -> None:
    if scheduler.running:
        return
    scheduler.add_job(run_scan, "interval", seconds=interval_seconds(), id=JOB_ID,
                      max_instances=1, coalesce=True, replace_existing=True)
    scheduler.start()


def reschedule() -> None:
    if scheduler.running:
        scheduler.reschedule_job(JOB_ID, trigger="interval", seconds=interval_seconds())


def stop() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
