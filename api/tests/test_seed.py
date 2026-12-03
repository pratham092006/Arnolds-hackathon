from datetime import datetime

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.db import Base
from app.domain.routing import resolve_owner
from app.enums import OFFICER_ROLES
from app.models import CaseEvent, Complaint, District, Notification, State, Station, Suspect, User
from app.seed import seed_demo


def test_seed_repeatable_complete_and_routable():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    now = datetime(2026, 12, 3, 10)
    with Session(engine) as db:
        seed_demo(db, now)
        db.commit()
        before = {
            model: db.scalar(select(func.count()).select_from(model))
            for model in (
                State,
                District,
                Station,
                User,
                Complaint,
                Suspect,
                CaseEvent,
                Notification,
            )
        }
        seed_demo(db, now)
        db.commit()
        assert before == {
            model: db.scalar(select(func.count()).select_from(model)) for model in before
        }
        assert [before[m] for m in (State, District, Station, Complaint, Suspect)] == [
            3,
            6,
            12,
            50,
            200,
        ]
        assert db.scalar(select(func.count(User.id)).where(User.role.in_(OFFICER_ROLES))) == 34
        for complaint in db.scalars(select(Complaint)):
            for level in range(5):
                assert resolve_owner(db, complaint, level) is not None
            assert len(complaint.events) == 2
            for notification in db.scalars(
                select(Notification).where(Notification.complaint_id == complaint.id)
            ):
                assert complaint.ack_no in notification.message
        hero = db.scalar(select(Complaint).where(Complaint.ack_no == "CS-DEMO-0001"))
        assert hero.golden_hour and hero.amount_lost == 40000
        suspect = db.scalar(select(Suspect).where(Suspect.value == "demo-job-scam@upi"))
        assert suspect.report_count == 14


def test_seed_leaves_existing_records_untouched():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        existing = State(name="Existing state")
        db.add(existing)
        db.flush()
        seed_demo(db)
        assert db.get(State, existing.id).name == "Existing state"
        assert db.scalar(select(func.count(State.id))) == 4
