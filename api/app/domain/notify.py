"""Simulated notifications: an in-app inbox row plus a console SMS log (D4)."""

import logging

from sqlalchemy.orm import Session

from app.models import Notification

log = logging.getLogger("notify")


def notify(
    db: Session,
    user_id: int | None,
    message: str,
    complaint_id: int | None = None,
    channel: str = "sms",
) -> None:
    if user_id is None:
        return
    db.add(Notification(user_id=user_id, complaint_id=complaint_id, channel=channel, message=message))
    log.info("[%s -> user %s] %s", channel.upper(), user_id, message)
