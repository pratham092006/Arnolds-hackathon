"""ROUTE: small demo pincode directory; production needs a complete official dataset."""

import csv
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Complaint, District, State, Station, User


def choose_station(
    db: Session, user: User, *, station_id: int | None, district_id: int | None, pincode: str | None
) -> int:
    if station_id is not None:
        if db.get(Station, station_id) is None:
            raise HTTPException(422, "Unknown station")
        return station_id
    if pincode:
        with (Path(__file__).resolve().parents[1] / "data" / "pincodes.csv").open() as stream:
            entry = next((row for row in csv.DictReader(stream) if row["pincode"] == pincode), None)
        if entry is None:
            raise HTTPException(422, "Pincode not in demo directory; select a district or station")
        found = db.scalar(
            select(District.id)
            .join(State)
            .where(District.name == entry["district"], State.name == entry["state"])
        )
        if found is None or (district_id is not None and district_id != found):
            raise HTTPException(422, "Pincode and district are unavailable or inconsistent")
        district_id = found
    if district_id is None and user.station_id:
        return user.station_id
    if district_id is None:
        # Compatibility default for demo citizens with no location yet.
        selected = db.scalar(select(Station.id).order_by(Station.id).limit(1))
    else:
        load = (
            select(func.count(Complaint.id))
            .where(Complaint.station_id == Station.id, Complaint.status != "closed")
            .correlate(Station)
            .scalar_subquery()
        )
        selected = db.scalar(
            select(Station.id)
            .where(Station.district_id == district_id)
            .order_by(load, Station.id)
            .limit(1)
        )
    if selected is None:
        raise HTTPException(503, "No police stations configured for this location")
    return selected
