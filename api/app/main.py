import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError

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

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-site",
    "X-Permitted-Cross-Domain-Policies": "none",
    "Cache-Control": "no-store",
}
# Swagger UI / ReDoc load scripts from a CDN, so they skip the strict CSP.
DOCS_PATHS = ("/docs", "/redoc")


@app.exception_handler(DataError)
async def bad_value(_: Request, exc: DataError):
    # e.g. an id beyond Postgres' integer range: the client's input is wrong, not the server.
    return JSONResponse({"detail": "Invalid value in request"}, status_code=422)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    if not request.url.path.startswith(DOCS_PATHS):
        response.headers.setdefault(
            "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
        )
    if request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    return response


for r in (auth.router, me.router, ai.router, complaints.router, officer.router, checker.router, admin.router,
          evidence.router, bank.router, community.router):
    app.include_router(r)


@app.get("/health", tags=["meta"])
def health():
    return {"ok": True}
