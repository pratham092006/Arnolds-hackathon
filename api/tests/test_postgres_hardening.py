"""Opt-in integration check against a disposable PostgreSQL database only.

CODEX_TEST_POSTGRES_URL=postgresql+psycopg://... pytest tests/test_postgres_hardening.py
"""

import os
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.db import Base
from app.models import CaseEvent, EscalationReport, User
from app.seed import seed_demo


@pytest.mark.skipif(
    not os.environ.get("CODEX_TEST_POSTGRES_URL"), reason="Disposable PostgreSQL not configured"
)
def test_postgres_append_only_and_rls():
    engine = create_engine(os.environ["CODEX_TEST_POSTGRES_URL"])
    # Disposable database only: start from empty tables even if other tests ran there first.
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(text("CREATE SCHEMA IF NOT EXISTS auth"))
        connection.execute(
            text("""CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
          LANGUAGE sql STABLE AS $$
          SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$""")
        )
        connection.execute(
            text("""DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
            CREATE ROLE authenticated NOLOGIN;
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
            CREATE ROLE anon NOLOGIN;
          END IF;
        END $$""")
        )
    with Session(engine) as db:
        seed_demo(db)
        citizen = db.scalar(select(User).where(User.name == "Ramesh"))
        citizen.auth_uid = "00000000-0000-0000-0000-000000000001"
        db.commit()
        event_id = db.scalar(select(CaseEvent.id).limit(1))
        report_id = db.scalar(select(EscalationReport.id).limit(1))
        assert report_id is not None  # the seed escalates cases, so reports exist
    migrations = Path(__file__).resolve().parents[1] / "db/migrations"
    for name in ("001_hardening.sql", "002_escalation_reports.sql"):
        sql = (migrations / name).read_text()
        with engine.connect() as connection:
            connection.execute(text(sql))
            connection.commit()
            # A second run must also be safe.
            connection.execute(text(sql))
            connection.commit()
    with engine.begin() as connection:
        connection.execute(text("SET LOCAL ROLE authenticated"))
        connection.execute(
            text("SELECT set_config('request.jwt.claim.sub', :sub, true)"),
            {"sub": "00000000-0000-0000-0000-000000000001"},
        )
        assert connection.scalar(text("SELECT count(*) FROM public.complaints")) == 25
        assert connection.scalar(text("SELECT count(*) FROM public.users")) == 1
        # Citizens never see the officers' missed-deadline records, even on their own case.
        assert connection.scalar(text("SELECT count(*) FROM public.escalation_reports")) == 0
    with engine.begin() as connection:
        connection.execute(text("SET LOCAL ROLE authenticated"))
        assert connection.scalar(text("SELECT count(*) FROM public.complaints")) == 0
    with pytest.raises(DBAPIError, match="append-only"), engine.begin() as connection:
        connection.execute(
            text("UPDATE public.case_events SET note='tampered' WHERE id=:id"), {"id": event_id}
        )
    with pytest.raises(DBAPIError, match="append-only"), engine.begin() as connection:
        connection.execute(text("DELETE FROM public.case_events WHERE id=:id"), {"id": event_id})
    with pytest.raises(DBAPIError, match="append-only"), engine.begin() as connection:
        connection.execute(text("UPDATE public.escalation_reports SET reason='x' WHERE id=:id"),
                           {"id": report_id})
    with pytest.raises(DBAPIError, match="append-only"), engine.begin() as connection:
        connection.execute(text("DELETE FROM public.escalation_reports WHERE id=:id"),
                           {"id": report_id})
    engine.dispose()
