"""ORM tables. Mirrors the PRD "Core data model", plus geography, contributors and notifications."""

from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.clock import utcnow
from app.db import Base


class State(Base):
    __tablename__ = "states"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)


class District(Base):
    __tablename__ = "districts"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    state_id: Mapped[int] = mapped_column(ForeignKey("states.id"))


class Station(Base):
    __tablename__ = "stations"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))  # e.g. "Cyber Cell, Ghatkopar"
    district_id: Mapped[int] = mapped_column(ForeignKey("districts.id"))


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    auth_uid: Mapped[str | None] = mapped_column(String(64), unique=True)  # Supabase auth sub
    role: Mapped[str] = mapped_column(String(20), index=True)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str | None] = mapped_column(String(20), index=True)
    preferred_language: Mapped[str] = mapped_column(String(8), default="en")
    station_id: Mapped[int | None] = mapped_column(ForeignKey("stations.id"))
    district_id: Mapped[int | None] = mapped_column(ForeignKey("districts.id"))
    state_id: Mapped[int | None] = mapped_column(ForeignKey("states.id"))


class Complaint(Base):
    __tablename__ = "complaints"
    id: Mapped[int] = mapped_column(primary_key=True)
    ack_no: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    citizen_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    narrative: Mapped[str] = mapped_column(Text)
    language: Mapped[str] = mapped_column(String(8), default="en")
    category: Mapped[str] = mapped_column(String(60))
    subcategory: Mapped[str] = mapped_column(String(60))
    ai_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    ai_summary: Mapped[str | None] = mapped_column(Text)
    category_overridden: Mapped[bool] = mapped_column(Boolean, default=False)

    amount_lost: Mapped[float] = mapped_column(Float, default=0.0)
    transaction_at: Mapped[datetime | None] = mapped_column(DateTime)
    golden_hour: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    station_id: Mapped[int] = mapped_column(ForeignKey("stations.id"), index=True)
    status: Mapped[str] = mapped_column(String(32), index=True)
    level: Mapped[int] = mapped_column(Integer, default=0, index=True)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)

    # SLA clock
    sla_started_at: Mapped[datetime] = mapped_column(DateTime)
    sla_due_at: Mapped[datetime | None] = mapped_column(DateTime, index=True)
    sla_warned_pct: Mapped[int] = mapped_column(Integer, default=0)  # 0, 50 or 80
    paused: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    paused_at: Mapped[datetime | None] = mapped_column(DateTime)
    paused_remaining_seconds: Mapped[float | None] = mapped_column(Float)
    reminders_sent: Mapped[int] = mapped_column(Integer, default=0)

    last_reset_action: Mapped[str | None] = mapped_column(String(40))
    last_progress_at: Mapped[datetime] = mapped_column(DateTime)
    under_review_streak: Mapped[int] = mapped_column(Integer, default=0)
    # Levels at which the citizen already used "Request escalation" (rule 6), e.g. [0, 1]
    citizen_escalated_levels: Mapped[list] = mapped_column(JSON, default=list)
    breached_levels: Mapped[list] = mapped_column(JSON, default=list)

    rating: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    evidence: Mapped[list["Evidence"]] = relationship(back_populates="complaint")
    entities: Mapped[list["Entity"]] = relationship(back_populates="complaint")
    events: Mapped[list["CaseEvent"]] = relationship(
        back_populates="complaint", order_by="CaseEvent.id"
    )


class ComplaintContributor(Base):
    """Previous owners stay on the case after escalation (rule 5)."""

    __tablename__ = "complaint_contributors"
    __table_args__ = (UniqueConstraint("complaint_id", "user_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    added_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Evidence(Base):
    __tablename__ = "evidence"
    id: Mapped[int] = mapped_column(primary_key=True)
    uploaded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    complaint_id: Mapped[int | None] = mapped_column(ForeignKey("complaints.id"), index=True)
    file_url: Mapped[str] = mapped_column(String(500))
    file_name: Mapped[str | None] = mapped_column(String(255))
    mime_type: Mapped[str | None] = mapped_column(String(100))
    size_bytes: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    ocr_text: Mapped[str | None] = mapped_column(Text)
    extracted_json: Mapped[dict | None] = mapped_column(JSON)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    complaint: Mapped[Complaint | None] = relationship(back_populates="evidence")


class Entity(Base):
    __tablename__ = "entities"
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)
    type: Mapped[str] = mapped_column(String(16), index=True)
    value: Mapped[str] = mapped_column(String(255), index=True)  # normalised

    complaint: Mapped[Complaint] = relationship(back_populates="entities")


class CaseEvent(Base):
    """Timeline + audit log. Append-only: updates and deletes raise."""

    __tablename__ = "case_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))  # None = system
    action_code: Mapped[str] = mapped_column(String(40), index=True)
    note: Mapped[str | None] = mapped_column(Text)
    from_status: Mapped[str | None] = mapped_column(String(32))
    to_status: Mapped[str | None] = mapped_column(String(32))
    from_level: Mapped[int | None] = mapped_column(Integer)
    to_level: Mapped[int | None] = mapped_column(Integer)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))  # owner at the time
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)

    complaint: Mapped[Complaint] = relationship(back_populates="events")


class EscalationReport(Base):
    """Missed-deadline report: who let the case slip, by how much, and who it went to.

    Written once per escalation by app.domain.accountability; append-only like case_events.
    Officer names, roles and stations are copied into `facts` so the record stays true even if
    an officer later moves station.
    """

    __tablename__ = "escalation_reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), index=True)
    kind: Mapped[str] = mapped_column(String(24))  # "sla_breach" or "citizen_request"
    from_level: Mapped[int] = mapped_column(Integer)
    to_level: Mapped[int] = mapped_column(Integer)
    # The owner who had the case when it slipped (None = nobody was assigned).
    failed_officer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    sent_to_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime)
    sla_due_at: Mapped[datetime | None] = mapped_column(DateTime)
    overdue_minutes: Mapped[float | None] = mapped_column(Float)  # policy minutes, demo-aware
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    actions_taken: Mapped[int] = mapped_column(Integer, default=0)
    times_opened: Mapped[int] = mapped_column(Integer, default=0)
    warnings_ignored: Mapped[list] = mapped_column(JSON, default=list)  # e.g. [50, 80]
    prior_misses: Mapped[int] = mapped_column(Integer, default=0)
    reason: Mapped[str] = mapped_column(Text)
    facts: Mapped[dict] = mapped_column(JSON, default=dict)
    report_text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)


@event.listens_for(CaseEvent, "before_update")
@event.listens_for(CaseEvent, "before_delete")
@event.listens_for(EscalationReport, "before_update")
@event.listens_for(EscalationReport, "before_delete")
def _case_events_are_append_only(mapper, connection, target):
    raise PermissionError(f"{target.__tablename__} is append-only")


class Suspect(Base):
    __tablename__ = "suspects"
    __table_args__ = (UniqueConstraint("type", "value"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    type: Mapped[str] = mapped_column(String(16), index=True)
    value: Mapped[str] = mapped_column(String(255), index=True)  # normalised
    report_count: Mapped[int] = mapped_column(Integer, default=1)
    first_seen: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    risk_score: Mapped[float] = mapped_column(Float, default=0.5)


class SlaPolicy(Base):
    """Configurable per level and category ("*" = any). Overrides app.domain.sla.DEFAULT_SLA."""

    __tablename__ = "sla_policies"
    __table_args__ = (UniqueConstraint("level", "category", "phase"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    level: Mapped[int] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(60), default="*")
    phase: Mapped[str] = mapped_column(String(16), default="action")  # "ack" or "action"
    normal_minutes: Mapped[int | None] = mapped_column(Integer)  # None = monitoring only
    golden_minutes: Mapped[int | None] = mapped_column(Integer)


class Notification(Base):
    """Simulated SMS / email / WhatsApp / in-app inbox (D4)."""

    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    complaint_id: Mapped[int | None] = mapped_column(ForeignKey("complaints.id"))
    channel: Mapped[str] = mapped_column(String(16), default="sms")
    message: Mapped[str] = mapped_column(Text)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class BankHoldRequest(Base):
    __tablename__ = "bank_hold_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"), unique=True)
    victim_bank: Mapped[str] = mapped_column(String(120))
    amount: Mapped[float] = mapped_column(Float)
    utr: Mapped[str | None] = mapped_column(String(100))
    suspect_identifier: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(20), default="sent")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)


class CallbackRequest(Base):
    __tablename__ = "callback_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(ForeignKey("complaints.id"))
    phone: Mapped[str] = mapped_column(String(20))
    preferred_time: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class SuspectReport(Base):
    __tablename__ = "suspect_reports"
    __table_args__ = (UniqueConstraint("user_id", "type", "value"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    type: Mapped[str] = mapped_column(String(16))
    value: Mapped[str] = mapped_column(String(255))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
