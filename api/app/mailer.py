"""Outbound email (SMTP). Used for L2 escalation alerts.

Emails are queued on the DB session and only sent after the transaction commits, on a
background thread, so a rolled-back escalation never emails anyone and a slow mail server
never blocks the escalation engine. Without SMTP settings nothing is sent (tests, dev).
"""

import logging
import smtplib
import threading
from email.message import EmailMessage

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.config import settings

log = logging.getLogger("mailer")
_KEY = "pending_emails"


def enabled() -> bool:
    return bool(settings.smtp_user and settings.smtp_password)


def queue_email(db: Session, to: str, subject: str, body: str) -> None:
    if not enabled() or not to:
        return
    db.info.setdefault(_KEY, []).append((to, subject, body))


def _deliver(to: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.email_from or settings.smtp_user
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
            s.starttls()
            s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
        log.info("email sent: %s", subject)
    except Exception:  # never let email break the case flow
        log.exception("email failed: %s", subject)


def _send_all(batch: list[tuple[str, str, str]]) -> None:
    for to, subject, body in batch:
        _deliver(to, subject, body)


@event.listens_for(Session, "after_commit")
def _after_commit(session: Session) -> None:
    batch = session.info.pop(_KEY, None)
    if batch:
        threading.Thread(target=_send_all, args=(batch,), daemon=True).start()


@event.listens_for(Session, "after_rollback")
def _after_rollback(session: Session) -> None:
    session.info.pop(_KEY, None)
