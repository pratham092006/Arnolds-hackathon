# Cyber Suraksha backend

From `api/`:

```bash
uv sync --group dev
cp .env.example .env
uv run python -m scripts.upgrade_schema
uv run python -m app.seed
uv run uvicorn app.main:app --reload
```

Swagger UI: `http://localhost:8000/docs`. The seed prints persona `X-Demo-User`
IDs. IDs repeat in an empty database and are preserved on reruns; use the printed
values in an existing database. Never enable demo authentication on a public deployment.

The seed creates 3 states, 6 districts, 12 stations, 50 complaints and 200 suspects.
It needs **34 officers**: 12 IOs + 12 SHOs + 6 SPs + 3 state nodal officers + I4C.
The ticket's proposed 30 cannot cover all those roles. A bank user is separate.

Evidence is private under `EVIDENCE_STORAGE_DIR` (default `api/uploads`). Run
`scripts.upgrade_schema` on existing development databases to add evidence ownership
without deleting data. Existing unattached evidence without a recorded owner cannot
be claimed through the API. Never mount uploads as static content.

Install system `tesseract` and Poppler's `pdftotext` for OCR. Uploads remain saved
with an explicit warning if OCR is unavailable. Text-based PDFs are supported;
scanned PDFs need image conversion first. Extraction falls back to rules when no
LLM key is configured. Files are served through authorised, hash-verified downloads.
Supabase private storage with 300-second signed URLs is a future storage adapter.

Bank holds, 1930 callbacks and notifications are **demo simulations**. They do not
contact banks, the helpline or a telecom provider.

URL lookalikes and shorteners work offline. `URL_INTEL_NETWORK=true` enables
WHOIS, verified TLS and HEAD redirect checks. Public destination IPs are validated
and pinned at every hop; private addresses and unsupported ports are blocked.
Network results cache for one hour. Socket/subprocess timeouts are three seconds,
but system DNS resolution depends on the OS resolver. Unknown checks do not prove safety.

Process-local limits: checker 20/minute per IP, AI 10/minute per authenticated user,
complaint submissions 5/hour per user. Multiple API processes need shared Redis
limits. Public aggregates cache 60 seconds. The pincode CSV is a small demo directory.

## Verification and API contract

```bash
uv run pytest -q
uv run ruff check app tests
uv run python -m scripts.export_openapi
```

Tests use SQLite and offline AI fallbacks. Installed Tesseract/ImageMagick enable
the real receipt OCR test. PostgreSQL integration is opt-in:

```bash
CODEX_TEST_POSTGRES_URL=postgresql+psycopg://USER@localhost:PORT/DISPOSABLE_DB \
  uv run pytest tests/test_postgres_hardening.py -q
```

Use a disposable database: that test creates tables, roles and synthetic data.

## PostgreSQL / Supabase hardening

Bootstrap ORM tables first, then review and apply the migrations in `db/migrations/` in
order, as database owner, through the Supabase SQL editor or:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/001_hardening.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_escalation_reports.sql
```

psql needs a `postgresql://` URL without SQLAlchemy's `+psycopg`. The migration
adds an append-only audit trigger and read policies for citizens and officers; 002 does the
same for the missed-deadline reports (officers only).
Direct client writes are revoked so state changes go through FastAPI.

Populate `users.auth_uid` with each Supabase Auth UUID through trusted administration.
No self-service role updates are allowed. Database owner/service connections bypass
RLS, so API authentication and jurisdiction checks remain necessary. Do not expose
the private helper schema in the Data API. See the
[Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).
Hosted storage buckets are not configured by this migration.

### Voice input (A5)

Marathi, and every language inside the phone app (its in-app browser has no speech
recognition), is recorded on the device and transcribed by `POST /ai/transcribe/{language}`
(`en`, `hi`, `mr`, `ta`, `bn`, `te`, `gu`). Without Whisper configured it returns 503 and the
citizen types instead.

Install `whisper.cpp` and download a **multilingual** GGML model such as
`ggml-small-q5_1.bin` from its model repository. Set `WHISPER_CLI` and
`WHISPER_MODEL` in the API environment to their absolute paths, then restart the
API. Keep the model outside Git.

The browser mic needs a secure context (HTTPS or localhost).
Updated iOS and Android builds capture audio with the system microphone and
can use the local demo API. Each clip is limited to 30 seconds, processed locally
by Whisper on the API host, and removed after transcription. The text is inserted
into the editable field. The user still submits the report or sends the message.
