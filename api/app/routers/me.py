from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_db
from app.models import Notification, User
from app.schemas import NotificationOut, UserOut
from app.validation import PathId
from app.views import user_out

router = APIRouter(tags=["me"])


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user_out(user)


@router.get("/notifications", response_model=list[NotificationOut])
def inbox(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Simulated SMS / WhatsApp / in-app inbox (D4)."""
    return db.scalars(
        select(Notification).where(Notification.user_id == user.id)
        .order_by(Notification.id.desc()).limit(100)
    ).all()


@router.post("/notifications/{notification_id}/read", status_code=204)
def mark_read(notification_id: PathId, db: Session = Depends(get_db),
              user: User = Depends(current_user)):
    n = db.get(Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise HTTPException(404, "not found")
    n.read = True
    db.commit()
