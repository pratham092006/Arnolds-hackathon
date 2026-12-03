"""Authentication and role checks (E4).

Production: Supabase phone-OTP login issues a JWT; we verify it with SUPABASE_JWT_SECRET and
map `sub` to users.auth_uid.
Dev / demo: with no secret configured, the X-Demo-User header (a users.id) picks the user,
so the front ends can switch persona instantly.
"""

from collections.abc import Callable

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.enums import Role
from app.models import User
from app.validation import MAX_DATABASE_ID


def token_claims(authorization: str | None) -> dict:
    """Verify a Supabase access token and return its claims."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "missing bearer token")
    try:
        return jwt.decode(
            authorization.split(" ", 1)[1],
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError as e:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid token") from e


def current_user(
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
    x_demo_user: int | None = Header(default=None, ge=1, le=MAX_DATABASE_ID),
) -> User:
    if settings.supabase_jwt_secret:
        claims = token_claims(authorization)
        user = db.scalars(select(User).where(User.auth_uid == claims.get("sub"))).first()
    else:
        if x_demo_user is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "send X-Demo-User in dev mode")
        user = db.get(User, x_demo_user)
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "unknown user")
    return user


def require_roles(*roles: Role) -> Callable[..., User]:
    allowed = set(roles)

    def dep(user: User = Depends(current_user)) -> User:
        if Role(user.role) not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "role not allowed")
        return user

    return dep


def mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    digits = "".join(ch for ch in phone if ch.isdigit())
    return digits[:2] + "X" * max(len(digits) - 4, 0) + digits[-2:] if len(digits) >= 6 else "XXXX"


def mask_account(value: str) -> str:
    return "X" * max(len(value) - 4, 0) + value[-4:]
