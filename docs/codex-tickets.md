# Codex tickets (back end)

Each ticket = one branch `feat/<ID>-<slug>` off `main`, one PR. Read `AGENTS.md` first.
Do not edit `api/app/domain/*`, `api/app/ai/llm.py` or `api/app/auth.py` unless a ticket
says so. Every ticket: tests added, `uv run pytest -q` + `uv run ruff check app tests` pass,
`api/openapi.json` regenerated if routes/schemas changed.

Priority order: T1 → T2 → T3 → T5 first (P0 for the demo), then the rest.

---

## T1 · SEED · Seed data script  (`feat/SEED-seed-data`)

STARTED: `api/app/seed.py` (`uv run python -m app.seed`). Finish it to this spec. Idempotent.

- Geography: 3 states (Maharashtra, Karnataka, Delhi), 6 districts (2 each; include Nashik and
  Mumbai), 12 stations (2 per district; include "Cyber Cell, Nashik" and "Cyber Cell, Ghatkopar").
- 30 officers: per station 1 SHO + at least 1 IO; 1 SP per district; 1 state nodal per state;
  1 `i4c_admin`; 1 `bank` user ("SBI Fraud Desk").
- Demo personas with FIXED ids printed at the end (front end uses them in `X-Demo-User`):
  Ramesh (citizen, Nashik, phone 9876543210, language mr), Priya (citizen, student),
  SI Patil (IO at Cyber Cell, Nashik), PI Deshmukh (SHO Nashik), SP Nashik, State Nodal MH,
  I4C Admin, SBI Fraud Desk.
- 50 sample complaints created through `app.domain.cases.create_complaint` (never insert
  complaint rows directly) across categories, some golden hour, some at L1/L2 (use
  `cases.escalate(..., breach=True)` with back-dated `now`), some closed via `officer_action`.
- 200 `suspects` rows (UPI IDs, phones, URLs) with report_count 1–30. Must include
  `hr.jobs.pay@axl` with report_count 14 (Priya's demo) and `kycupdate.help@ybl`.
- Seed `sla_policies` from `app.domain.sla.DEFAULT_SLA` so states can edit them.

Tests: run the seed twice against in-memory SQLite → counts are right and stable.

## T2 · A3/A4 · Evidence upload, OCR, SHA-256 manifest  (`feat/A4-evidence-upload`)

- `POST /evidence` (multipart, citizen only): accept png/jpg/webp/pdf, max 10 MB (reject others
  with 415/413). Compute SHA-256 while streaming, store file under `api/uploads/<sha256>.<ext>`
  (dev) — put storage behind a small `app/storage.py` interface so Supabase Storage with signed
  URLs (5-minute expiry) can be dropped in later.
- OCR: STARTED in `app/ocr.py` (tesseract/pdftotext, hashing). Reuse it; this ticket adds the
  HTTP endpoints, storage and the extractor wiring below.
- Run `app.ai.extractor.extract(ocr_text)` and save into `Evidence.ocr_text` /
  `extracted_json`. Response: `EvidenceOut {id, file_name, size_bytes, mime_type, sha256,
  uploaded_at, ocr_text, extraction: ExtractResponse}`. The citizen then sends `evidence_ids`
  in `POST /complaints` (already supported).
- `GET /officer/cases/{id}/evidence` → manifest list (sha256, size, upload time, file name);
  `GET /evidence/{id}/file` streams the file only for the owning citizen or an officer who can
  read the case, and re-verifies the hash (409 if it no longer matches).
- Tests: hash correctness, size/mime rejection, a generated PNG with text "UPI Ref No:
  431298765012" OCRs and extracts the UTR (skip with `pytest.importorskip` if tesseract missing),
  permission checks.

## T3 · C3 · URL intelligence  (`feat/C3-url-intel`)

Create `api/app/intel/__init__.py` and `api/app/intel/url_intel.py` exposing
`analyse(url: str) -> list[str]` (plain-language reasons; empty list = nothing found). The
scam checker already calls it. Checks, each with a 3 s timeout and failures ignored:
- Domain age via `python-whois`: "Domain registered N days ago" if < 180 days.
- Lookalike: Levenshtein / confusable-char distance ≤ 2 against a list in
  `app/intel/trusted_domains.txt` (sbi.co.in, onlinesbi.sbi, hdfcbank.com, icicibank.com,
  axisbank.com, paytm.com, phonepe.com, npci.org.in, incometax.gov.in, uidai.gov.in,
  cybercrime.gov.in, india.gov.in, ...), plus "contains a bank name but is not the bank's
  domain" (e.g. `sbi-kyc-update.in`).
- HTTPS: no HTTPS, expired or self-signed certificate.
- Redirect chain: follow up to 5 redirects with HEAD, report if it ends on another domain.
- Shorteners (bit.ly, tinyurl, ...): "Shortened link hides the real address".
- In-memory TTL cache (1 h). Add `python-whois` and `httpx` to dependencies.
Tests: lookalike + shortener logic offline; mock network calls.

## T4 · C4 · One-click Report Suspect  (`feat/C4-report-suspect`)

`POST /checker/report {type, value, note?}` (any logged-in user): normalise with
`extractor.normalise`, upsert `Suspect` (report_count += 1, last_seen = now, risk_score
recalculated `min(1, 0.3 + 0.05*report_count)`). One report per user per identifier (add a
`suspect_reports` table). Returns the updated suspect. Tests incl. duplicate report.

## T5 · B2/B3/B4 · Golden Hour bank hold + call-back + bank console  (`feat/B3-bank-hold`)

- Model `BankHoldRequest(id, complaint_id, victim_bank, amount, utr, suspect_identifier,
  status [sent, received, on_hold, rejected], created_at, updated_at)`.
- `POST /complaints/{id}/bank-hold` (citizen owner): builds the packet from the complaint +
  entities (UTR = first txn_id, suspect = first upi/account); 409 if not golden hour.
- `GET /bank/requests` and `POST /bank/requests/{id}/status {status, note}` for role `bank`.
- Each status change appends a case event. This needs a new `ActionCode` value
  (`bank_hold_update`); add it to `app/enums.py` and write events through
  `app.domain.cases._event` — informational events don't change status, so no state-machine
  change is needed. Notify the citizen ("SBI has put Rs 40,000 on hold").
- `POST /complaints/{id}/callback {phone?, preferred_time?}` stores a 1930 call-back request
  and notifies the owner officer.
- Include the hold request status in the citizen tracker response (add optional
  `bank_hold` field to `ComplaintOut` in `schemas.py` and fill it in `views.py`).

## T6 · D6 · Feedback and rating  (`feat/D6-feedback`)

`POST /complaints/{id}/feedback {rating 1-5, comment?}` only when status is `closed`, once.
Rating ≤ 2 appends a `low_rating_review` case event (new ActionCode) and notifies the SHO.

## T7 · F1/F2 · Public transparency endpoints  (`feat/F1-public-stats`)

No auth, aggregated + anonymised only. `GET /public/stats` → per state: complaints, median
first-response hours (submit → first clock-reset officer action), SLA compliance % (cases with
no `sla_breach` event), escalations to each level. `GET /public/trends` → top 5 subcategories
in the last 7 days with a static prevention tip per subcategory. Cache 60 s.

## T8 · SEC · Rate limiting  (`feat/SEC-rate-limit`)

Simple in-memory sliding window (no new infra): `/checker/*` 20/min per IP, `/ai/*` 10/min per
user, `POST /complaints` 5/hour per user. Return 429 with `Retry-After`. Tests.

## T9 · ROUTE · Station routing  (`feat/ROUTE-station-routing`)

Replace the TODO in `routers/complaints.py`: `ComplaintCreate` gets optional `pincode` and
`district_id`; pick the station via a `pincode → district` CSV (`api/data/pincodes.csv`, a small
sample is fine) then the least-loaded station in the district. Keep `station_id` override.

## T10 · E5 · Postgres hardening SQL  (`feat/E5-postgres-sql`)

`api/db/migrations/001_hardening.sql` for Supabase: trigger that raises on UPDATE/DELETE of
`case_events`; row-level-security policies (citizen reads own complaints/notifications only;
officers read complaints in their jurisdiction). Document how to apply it in `api/README.md`.
