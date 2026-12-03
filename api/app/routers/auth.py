"""Citizen sign-in. Officers, banks and admins are provisioned by seed/admin, never here."""

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import token_claims
from app.config import settings
from app.db import get_db
from app.enums import Role
from app.models import User
from app.schemas import CitizenLogin, UserOut
from app.views import user_out

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config")
def auth_config() -> dict[str, str]:
    """Public capability flag only; never returns credentials or account details."""
    return {"mode": "session" if settings.supabase_jwt_secret else "demo"}


def _last10(phone: str) -> str:
    return "".join(ch for ch in phone if ch.isdigit())[-10:]


@router.post("/citizen", response_model=UserOut)
def citizen_login(body: CitizenLogin, db: Session = Depends(get_db),
                  authorization: str | None = Header(default=None)):
    """Find or create the citizen account for this phone.

    With SUPABASE_JWT_SECRET set, the identity and phone come from the verified OTP token and
    the body only supplies the display name. In dev mode the phone in the body is trusted;
    the returned id goes in the X-Demo-User header.
    """
    auth_uid = None
    phone = _last10(body.phone)
    if settings.supabase_jwt_secret:
        claims = token_claims(authorization)
        auth_uid = claims.get("sub")
        if claims.get("phone"):
            phone = _last10(claims["phone"])
        user = db.scalars(select(User).where(User.auth_uid == auth_uid)).first()
    else:
        user = None
    if user is None:
        same_phone = db.scalars(select(User).where(User.phone == phone)).all()
        if any(u.role != Role.CITIZEN for u in same_phone):
            raise HTTPException(409, "This number belongs to a staff account")
        user = next((u for u in same_phone if auth_uid is None or u.auth_uid in (None, auth_uid)),
                    None)
    if user is None:
        user = User(role=Role.CITIZEN, name=body.name.strip(), phone=phone,
                    preferred_language=body.preferred_language)
        db.add(user)
    if auth_uid and user.auth_uid is None:
        user.auth_uid = auth_uid
    db.commit()
    return user_out(user)
