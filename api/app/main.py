import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import worker
from app.config import settings
from app.db import init_db
from app.routers import admin, ai, auth, bank, checker, community, complaints, evidence, me, officer

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    if settings.run_scheduler:
        worker.start()
    yield
    worker.stop()


app = FastAPI(
    title="Cyber Suraksha 2.0 API",
    version="0.1.0",
    description="Guided cyber-crime reporting, AI triage, SLA escalation and scam checking.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, me.router, ai.router, complaints.router, officer.router, checker.router, admin.router,
          evidence.router, bank.router, community.router):
    app.include_router(r)


@app.get("/health", tags=["meta"])
def health():
    return {"ok": True}
