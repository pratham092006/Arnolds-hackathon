import os

os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["LOCAL_LLM_URL"] = ""
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["RUN_SCHEDULER"] = "false"
os.environ["SUPABASE_JWT_SECRET"] = ""
# Tests must not depend on a developer's api/.env (e.g. rate limits off for rehearsals).
os.environ["RATE_LIMIT_ENABLED"] = "true"

from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models  # noqa: F401
from app.clock import runtime
from app.config import settings
from app.db import Base, get_db
from app.domain import cases
from app.enums import Role
from app.models import District, State, Station, User

settings.anthropic_api_key = None
settings.local_llm_url = None  # tests never reach the home GPU
settings.supabase_jwt_secret = None
settings.run_scheduler = False
settings.rate_limit_enabled = True
# Never send real email from tests, whatever api/.env says.
settings.smtp_user = None
settings.smtp_password = None
settings.l2_alert_email = None

T0 = datetime(2026, 12, 3, 10, 0, 0)


# Set TEST_DATABASE_URL (e.g. a throwaway Postgres) to run the suite against it.
# Every test drops and recreates all tables there, so never point it at real data.
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def db():
    if TEST_DATABASE_URL:
        engine = create_engine(TEST_DATABASE_URL)
        Base.metadata.drop_all(engine)
    else:
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                               poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    session = Session()
    runtime.demo_mode = False
    yield session
    session.close()
    engine.dispose()


@pytest.fixture
def world(db):
    """One state, two districts, two stations, and an officer at every level."""
    mh = State(name="Maharashtra")
    db.add(mh)
    db.flush()
    nashik = District(name="Nashik", state_id=mh.id)
    mumbai = District(name="Mumbai", state_id=mh.id)
    db.add_all([nashik, mumbai])
    db.flush()
    st = Station(name="Cyber Cell, Nashik", district_id=nashik.id)
    other = Station(name="Cyber Cell, Ghatkopar", district_id=mumbai.id)
    db.add_all([st, other])
    db.flush()
    u = {
        "citizen": User(role=Role.CITIZEN, name="Ramesh", phone="9876543210"),
        "io": User(role=Role.IO, name="SI Patil", station_id=st.id, district_id=nashik.id,
                   state_id=mh.id),
        "io2": User(role=Role.IO, name="SI Kale", station_id=st.id, district_id=nashik.id,
                    state_id=mh.id),
        "sho": User(role=Role.SHO, name="PI Deshmukh", station_id=st.id, district_id=nashik.id,
                    state_id=mh.id),
        "sp": User(role=Role.SP, name="SP Nashik", district_id=nashik.id, state_id=mh.id),
        "sp_other": User(role=Role.SP, name="DCP Mumbai", district_id=mumbai.id, state_id=mh.id),
        "state": User(role=Role.STATE_NODAL, name="State Nodal MH", state_id=mh.id),
        "i4c": User(role=Role.I4C_ADMIN, name="I4C Admin"),
    }
    db.add_all(u.values())
    db.commit()
    return {"station": st, "other_station": other, **u}


def file_complaint(db, world, now=T0, amount=40000.0, transaction_at=None, **kw):
    c = cases.create_complaint(
        db, world["citizen"],
        narrative=kw.get("narrative", "Fake KYC call, paid Rs 40,000 to fraud@ybl"),
        language="mr", category="online_financial_fraud", subcategory="fake_kyc_fraud",
        ai_confidence=0.9, ai_summary=None, category_overridden=False, amount_lost=amount,
        transaction_at=transaction_at, station_id=world["station"].id,
        entities=kw.get("entities", [("upi", "fraud@ybl")]), now=now,
    )
    db.commit()
    return c


@pytest.fixture
def client(db, world):
    from app.main import app
    from app.rate_limit import limiter

    limiter.events.clear()

    def _get_db():
        yield db

    app.dependency_overrides[get_db] = _get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def as_user(user):
    return {"X-Demo-User": str(user.id)}
