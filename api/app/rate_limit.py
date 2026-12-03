"""SEC: process-local sliding windows for the single-process hackathon API.

Use a shared Redis implementation before running multiple API processes. Client IP
comes from ASGI, never directly from an untrusted forwarding header.
"""

import math
import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request

from app.auth import current_user
from app.config import settings
from app.models import User


class SlidingWindow:
    def __init__(self):
        self.events = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, key: tuple, maximum: int, seconds: int):
        if not settings.rate_limit_enabled:
            return
        now = time.monotonic()
        with self.lock:
            # Evict expired identities and bound memory under rotating-IP traffic.
            if len(self.events) > 10000:
                for old in list(self.events):
                    if not self.events[old] or now - self.events[old][-1] > 3600:
                        del self.events[old]
                if len(self.events) > 10000:
                    raise HTTPException(
                        429, "Rate limiter at capacity", headers={"Retry-After": "60"}
                    )
            events = self.events[key]
            while events and events[0] <= now - seconds:
                events.popleft()
            if len(events) >= maximum:
                retry = max(1, math.ceil(events[0] + seconds - now))
                raise HTTPException(429, "Too many requests", headers={"Retry-After": str(retry)})
            events.append(now)


limiter = SlidingWindow()


def checker_limit(request: Request):
    limiter.check(("checker", request.client.host if request.client else "unknown"), 20, 60)


def ai_limit(user: User = Depends(current_user)):
    limiter.check(("ai", user.id), 10, 60)


def complaint_limit(user: User = Depends(current_user)):
    limiter.check(("complaint", user.id), 5, 3600)


def evidence_limit(user: User = Depends(current_user)):
    # Every upload runs OCR, which is CPU-heavy.
    limiter.check(("evidence", user.id), 20, 3600)
