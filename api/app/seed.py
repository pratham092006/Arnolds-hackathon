"""Synthetic, repeatable hackathon fixtures. Run: python -m app.seed.

No real victim data. Existing records are preserved; fixture identities are reserved
for this seed. The caller owns the transaction when using seed_demo().
"""

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.extractor import normalise
from app.clock import utcnow
from app.domain.cases import create_complaint, escalate, officer_action
from app.domain.sla import DEFAULT_SLA
from app.enums import ActionCode, Role
from app.models import Complaint, District, Notification, SlaPolicy, State, Station, Suspect, User

STATES = ("Maharashtra", "Karnataka", "Delhi")
DISTRICTS = ("Nashik", "Mumbai", "Bengaluru", "Mysuru", "New Delhi", "South Delhi")


def _get_or_add(db: Session, model, lookup: dict, **values):
    row = db.scalar(select(model).filter_by(**lookup))
    if row is None:
        row = model(**lookup, **values)
        db.add(row)
        db.flush()
    return row


def seed_demo(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Ensure the PRD's fixture counts, without deleting or duplicating existing data."""
    now = now or utcnow()
    states = [_get_or_add(db, State, {"name": name}) for name in STATES]
    districts = [
        _get_or_add(db, District, {"name": name, "state_id": states[i // 2].id})
        for i, name in enumerate(DISTRICTS)
    ]
    stations = []
    for district in districts:
        for locality in ("Central", "East"):
            name = f"Cyber Cell, {district.name} {locality}"
            if district.name == "Nashik" and locality == "Central":
                name = "Cyber Cell, Nashik"
            if district.name == "Mumbai" and locality == "Central":
                name = "Cyber Cell, Ghatkopar"
            stations.append(
                _get_or_add(
                    db,
                    Station,
                    {"name": name, "district_id": district.id},
                )
            )

    # Full coverage needs 34 officers: one IO and SHO per station, six SPs,
    # three state nodal officers and one I4C admin (exceeds the PRD minimum of 30).
    for i, station in enumerate(stations):
        district = districts[i // 2]
        _get_or_add(
            db,
            User,
            {"name": "SI Patil" if i == 0 else f"Demo IO {i + 1:02d}", "role": Role.IO},
            station_id=station.id,
            district_id=district.id,
            state_id=district.state_id,
        )
    for i in range(12):
        station = stations[i]
        district = districts[i // 2]
        _get_or_add(
            db,
            User,
            {"name": "PI Deshmukh" if i == 0 else f"Demo SHO {i + 1:02d}", "role": Role.SHO},
            station_id=station.id,
            district_id=district.id,
            state_id=district.state_id,
        )
    for i, district in enumerate(districts):
        _get_or_add(
            db,
            User,
            {"name": f"SP {district.name}", "role": Role.SP},
            district_id=district.id,
            state_id=district.state_id,
        )
    for i, state in enumerate(states):
        _get_or_add(
            db,
            User,
            {
                "name": "State Nodal MH" if i == 0 else f"Demo State Nodal {i + 1:02d}",
                "role": Role.STATE_NODAL,
            },
            state_id=state.id,
        )
    _get_or_add(db, User, {"name": "I4C Admin", "role": Role.I4C_ADMIN})
    _get_or_add(db, User, {"name": "SBI Fraud Desk", "role": Role.BANK})
    ramesh = _get_or_add(
        db,
        User,
        {"name": "Ramesh", "role": Role.CITIZEN},
        phone="9876543210",
        station_id=stations[0].id,
        preferred_language="mr",
    )
    priya = _get_or_add(db, User, {"name": "Priya", "role": Role.CITIZEN}, phone="9000000002")
    for (level, phase), (normal, golden) in DEFAULT_SLA.items():
        _get_or_add(
            db,
            SlaPolicy,
            {"level": level, "phase": phase, "category": "*"},
            normal_minutes=normal,
            golden_minutes=golden,
        )

    scenarios = (
        ("fake_kyc_fraud", "A fake KYC caller took Rs 40,000 through UPI.", 40000),
        ("job_scam", "A job offer asked for a registration fee through UPI.", 2500),
        ("upi_fraud", "A fake refund collect request debited my UPI account.", 8000),
        ("investment_trading_scam", "An investment group disappeared with my deposit.", 15000),
        ("customer_care_fraud", "A fake customer care agent asked for remote access.", 0),
    )
    for i in range(50):
        ack = f"CS-DEMO-{i + 1:04d}"
        if db.scalar(select(Complaint.id).where(Complaint.ack_no == ack)):
            continue
        subcategory, narrative, amount = scenarios[i % len(scenarios)]
        created = now - timedelta(minutes=10) if i % 2 == 0 else now - timedelta(days=2)
        complaint = create_complaint(
            db,
            ramesh if i % 2 == 0 else priya,
            narrative=narrative,
            language="mr" if i % 2 == 0 else "en",
            category="online_financial_fraud",
            subcategory=subcategory,
            ai_confidence=0.92,
            ai_summary=narrative,
            category_overridden=False,
            amount_lost=amount,
            transaction_at=created,
            station_id=stations[i % 12].id,
            entities=[
                ("upi", "hr.jobs.pay@axl" if i % 5 == 1 else "kycupdate.help@ybl"),
                ("txn_id", f"43129876{i:04d}"),
            ],
            now=created,
        )
        old_ack = complaint.ack_no
        complaint.ack_no = ack
        db.flush()
        for notification in db.scalars(
            select(Notification).where(Notification.complaint_id == complaint.id)
        ):
            notification.message = notification.message.replace(old_ack, ack)
        if i > 0 and i % 10 in (1, 2):
            for step in range(i % 10):
                escalate(
                    db,
                    complaint,
                    created + timedelta(hours=step + 1),
                    reason="Synthetic demo SLA breach",
                    breach=True,
                )
        elif i > 0 and i % 10 == 3:
            officer = db.get(User, complaint.owner_id)
            officer_action(
                db,
                complaint,
                officer,
                ActionCode.BANK_CONTACTED,
                "Synthetic demo: bank contacted",
                created + timedelta(minutes=1),
            )
            officer_action(
                db,
                complaint,
                officer,
                ActionCode.CLOSE,
                "Synthetic demo: resolved",
                created + timedelta(minutes=2),
            )

    suspects = [("upi", "hr.jobs.pay@axl", 14), ("upi", "kycupdate.help@ybl", 23)]
    for i in range(198):
        kind = ("upi", "phone", "url")[i % 3]
        value = {
            "upi": f"demo-suspect-{i:03d}@upi",
            "phone": f"+91900000{i:04d}",
            "url": f"https://demo-scam-{i:03d}.invalid",
        }[kind]
        suspects.append((kind, value, 1 + i % 19))
    for kind, value, reports in suspects:
        value = normalise(kind, value)
        _get_or_add(
            db,
            Suspect,
            {"type": kind, "value": value},
            report_count=reports,
            first_seen=now - timedelta(days=10),
            last_seen=now,
            risk_score=0.9,
        )
    db.flush()
    return {
        "states": 3,
        "districts": 6,
        "stations": 12,
        "officers": 34,
        "complaints": 50,
        "suspects": 200,
    }


def main() -> None:
    from app.db import SessionLocal, init_db

    init_db()
    with SessionLocal.begin() as db:
        counts = seed_demo(db)
    print(f"Synthetic demo fixtures ready: {counts}")
    with SessionLocal() as db:
        for name in (
            "Ramesh",
            "Priya",
            "SI Patil",
            "PI Deshmukh",
            "SP Nashik",
            "State Nodal MH",
            "I4C Admin",
            "SBI Fraud Desk",
        ):
            user = db.scalar(select(User).where(User.name == name))
            print(f"{name}: X-Demo-User: {user.id}")


if __name__ == "__main__":
    main()
