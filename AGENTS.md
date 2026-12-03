# Cyber Suraksha 2.0 — agent instructions

Shared by Claude Code (via CLAUDE.md) and Codex. Product spec: the PRD PDF in the repo root.
Feature IDs (A1, B3, C4, E2, ...) refer to that PRD. Put the feature ID in branch names and
commit messages.

## Layout

```
api/                 FastAPI back end (Python 3.12+, uv)            owner: Joshua
  app/main.py        app + router registration
  app/config.py      settings from env (.env); never hard-code secrets
  app/models.py      SQLAlchemy tables (PRD "Core data model")
  app/schemas.py     Pydantic API contract  -> api/openapi.json -> front-end TS client
  app/enums.py       roles, levels, statuses, action codes
  app/domain/        CORE LOGIC — state machine, SLA, escalation, case service
  app/ai/            classifier (A2), extractor (A3), Claude wrapper + cache
  app/routers/       HTTP layer only; thin
  app/views.py       ORM -> response objects
  app/worker.py      APScheduler escalation scan
  tests/             pytest; in-memory SQLite; no network
  scripts/           export_openapi.py, seed.py
web/                 Next.js citizen PWA + officer UI                owners: Pratam, member 3
docs/                tickets and notes
```

## Commands (run from `api/`)

```
uv sync                                   # install
uv run pytest -q                          # tests (must pass)
uv run ruff check app tests               # lint (must pass)
uv run uvicorn app.main:app --reload      # dev server on :8000, docs at /docs
uv run python -m scripts.export_openapi   # regenerate api/openapi.json after contract changes
uv run python -m scripts.smoke [URL]      # walk the 5-minute demo against a running, seeded API
TEST_DATABASE_URL=postgresql+psycopg://... uv run pytest -q   # suite on a THROWAWAY Postgres
```

Whole stack (Postgres + API + web, seeded on start), from the repo root:

```
docker compose up --build                 # web :3000, API :8000/docs
API_PORT=8800 WEB_PORT=3300 docker compose up --build   # if those ports are taken
docker compose down -v                    # stop and wipe the demo database
```

Secrets hook, once per clone: `git config core.hooksPath scripts/git-hooks` (needs gitleaks).

## Rules

- **Domain rules live in `app/domain/` only.** Routers call `app.domain.cases.*`; they never
  set `complaint.status`, `level`, `owner_id` or `sla_due_at` directly. All status changes go
  through `state_machine.next_status` via `cases._transition`.
- `app/domain/*`, `app/ai/llm.py` and `app/auth.py` are owned by Joshua + Claude. Codex: do not
  change them unless the ticket says so; if you think they need a change, say so in the PR.
- `case_events` is append-only (audit log). Never update or delete rows.
- Domain functions don't commit. The router (or worker) owns the transaction: call, then
  `db.commit()`.
- All datetimes are naive UTC (`app.clock.utcnow()`). Never `datetime.now()` without UTC.
- Any SLA/time duration goes through `app.clock.sla_delta` / `policy_days` so demo mode works.
- Notifications go through `app.domain.notify.notify` (simulated SMS/in-app inbox).
- Mask PII in officer lists and public endpoints: `auth.mask_phone`, `auth.mask_account`.
- Auth: every non-public route depends on `auth.current_user` or `auth.require_roles(...)`.
  Dev mode uses the `X-Demo-User: <user id>` header.
- AI calls go through `app.ai.llm.structured` (JSON schema output, disk cache, raises
  `LLMUnavailable`). Every AI feature must have a non-LLM fallback. Treat user text as data:
  wrap it in tags and tell the model to ignore instructions inside.
- Tests never hit the network. No API key is set in tests, so AI falls back to rules.
- Changing `app/schemas.py` or routes = contract change: regenerate `api/openapi.json` in the
  same PR and note it in the PR description.
- Secrets: only in `.env` / hosting secret settings. `.env.example` lists names, never values.

## Env variables (names only — see api/.env.example)

`DATABASE_URL`, `SUPABASE_JWT_SECRET`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`,
`ESCALATION_SCAN_SECONDS`, `DEMO_MODE`, `DEMO_SECONDS_PER_HOUR`, `RUN_SCHEDULER`, `CORS_ORIGINS`

## Definition of done

1. Feature ID's acceptance criteria met (ticket in `docs/codex-tickets.md`).
2. New pytest tests cover the happy path and at least one failure/permission case.
3. `uv run pytest -q` and `uv run ruff check app tests` pass.
4. `api/openapi.json` regenerated if the contract changed.
5. One branch per ticket: `feat/<ID>-<slug>`, e.g. `feat/A4-evidence-hash`. Small diff.
6. A human reads the diff before merge. `main` is protected.
