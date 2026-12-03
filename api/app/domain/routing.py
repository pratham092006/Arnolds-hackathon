"""Who owns a case at each level of the ladder."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.enums import LEVEL_ROLE, Level, Role, Status
from app.models import Complaint, District, Station, User


def resolve_owner(db: Session, complaint: Complaint, level: int) -> User | None:
    station = db.get(Station, complaint.station_id)
    district = db.get(District, station.district_id) if station else None
    role = LEVEL_ROLE[Level(level)]
    q = select(User).where(User.role == role)

    if role == Role.IO:
        # Least-loaded IO at the station.
        open_cases = (
            select(func.count(Complaint.id))
            .where(Complaint.owner_id == User.id, Complaint.status != Status.CLOSED)
            .correlate(User)
            .scalar_subquery()
        )
        q = q.where(User.station_id == complaint.station_id).order_by(open_cases, User.id)
    elif role == Role.SHO:
        q = q.where(User.station_id == complaint.station_id)
    elif role == Role.SP:
        q = q.where(User.district_id == (district.id if district else None))
    elif role == Role.STATE_NODAL:
        q = q.where(User.state_id == (district.state_id if district else None))
    return db.scalars(q.order_by(User.id).limit(1)).first()


def owner_label(db: Session, complaint: Complaint) -> str:
    """'Cyber Cell, Ghatkopar · Station IO' style label for the tracker (D1)."""
    from app.enums import LEVEL_LABEL

    level_label = LEVEL_LABEL[Level(complaint.level)]
    if complaint.level <= Level.L1_SHO:
        station = db.get(Station, complaint.station_id)
        return f"{station.name} · {level_label}" if station else level_label
    if complaint.level == Level.L2_DISTRICT_SP:
        station = db.get(Station, complaint.station_id)
        district = db.get(District, station.district_id) if station else None
        return f"{level_label}, {district.name}" if district else level_label
    return level_label


def in_jurisdiction(db: Session, complaint: Complaint, user: User) -> bool:
    """Whether a supervisor's area covers this complaint's station."""
    role = Role(user.role)
    if role == Role.I4C_ADMIN:
        return True
    station = db.get(Station, complaint.station_id)
    if station is None:
        return False
    if role in (Role.IO, Role.SHO):
        return user.station_id == station.id
    if role == Role.SP:
        return user.district_id == station.district_id
    if role == Role.STATE_NODAL:
        district = db.get(District, station.district_id)
        return district is not None and user.state_id == district.state_id
    return False


def jurisdiction_filter(user: User):
    """SQLAlchemy WHERE clause selecting complaints in the user's area."""
    role = Role(user.role)
    if role == Role.I4C_ADMIN:
        return Complaint.id.is_not(None)
    if role in (Role.IO, Role.SHO):
        return Complaint.station_id == user.station_id
    if role == Role.SP:
        return Complaint.station_id.in_(
            select(Station.id).where(Station.district_id == user.district_id))
    if role == Role.STATE_NODAL:
        return Complaint.station_id.in_(
            select(Station.id).join(District, Station.district_id == District.id)
            .where(District.state_id == user.state_id))
    return Complaint.id.is_(None)
