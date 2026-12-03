# Codex implementation handoff

Read all 18 PRD pages and the concrete Codex tickets added during the parallel build.
Changes remain in the shared working tree for human review. Codex did not switch
branches, merge, push or deploy while Claude and Pratam were writing concurrently.

## Delivered

- **T1 / SEED:** repeatable synthetic fixtures and named personas, all five routing
  levels, escalated/closed cases, 50 complaints, 200 suspects and SLA policies.
  34 officers are required for the requested roles (12 IO + 12 SHO + 6 SP + 3 state
  nodal + I4C), exceeding the inconsistent proposed count of 30. Bank user is separate.
- **T2 / A3/A4:** private local storage, citizen upload, OCR/extraction, SHA-256
  manifest, authorised downloads and integrity verification. Ownership is checked
  and locked before evidence is attached to a complaint.
- **T3 / C3:** checker integration, trusted-domain file, edit-distance/brand checks,
  shorteners, optional WHOIS/TLS/redirect enrichment and one-hour cache. Live network
  checks require `URL_INTEL_NETWORK=true`; offline heuristics always work.
- **T4 / C4:** normalised suspect reports, one per user per identifier, count/risk updates.
- **T5 / B2–B4:** simulated bank-hold packet, bank role endpoints, status transitions,
  tracker hold status, callback persistence and notifications.
- **T6 / D6:** closure-only feedback, once per complaint; low ratings notify a supervisor.
- **T7 / F1/F2:** anonymous state aggregates and recent scam trends, cached 60 seconds.
- **T8 / SEC:** process-local sliding windows with 429 and Retry-After.
- **T9 / ROUTE:** demo pincode directory and least-loaded station selection.
- **T10 / E5:** PostgreSQL RLS and append-only audit migration, tested against
  disposable PostgreSQL 18, including repeated application.

## Frontend integration

Updated contract: `api/openapi.json`. Complaint creation adds optional `pincode`
and `district_id`; tracker responses add `bank_hold`.

- `POST /evidence`: multipart field `file`; submit its ID in `evidence_ids` when filing.
  `ocr_warning` explains unreadable/unavailable OCR while preserving the original.
- `POST /complaints/{id}/bank-hold`: `{"victim_bank":"SBI"}`.
- `GET /bank/requests` and `POST /bank/requests/{id}/status` require the bank persona.
  Status body: `{"status":"received","note":"Received in demo console"}`;
  next status is `on_hold` or `rejected`. Bank operations are explicitly simulated.
- `POST /complaints/{id}/callback`, `/feedback`, `POST /checker/report`,
  `GET /public/stats` and `/public/trends` are ready for UI wiring.
- Priya: `hr.jobs.pay@axl`, 14 reports. Ramesh: `kycupdate.help@ybl`.
  First seeded complaint: `CS-DEMO-0001`.
- Run `cd api && uv run python -m app.seed` for the actual persona header IDs.

## Run and deployment notes

See `api/README.md`. Existing development databases need the additive
`uv run python -m scripts.upgrade_schema` before startup. Never delete the shared
database to upgrade it. New databases receive all tables through the ORM.

Hosted Supabase Storage/signed URLs remain an adapter. Scanned PDF OCR needs image
conversion. Production needs shared rate limits and a complete pincode directory.
PostgreSQL hardening has not been applied to a hosted project.

The shared checkout prevented safe per-ticket branch switching while other tools
were writing. Human review and feature-branch commits/PRs are required before merge.

## Final verification

71 tests passed in the shared backend, including the optional PostgreSQL integration
and real Tesseract receipt test. `ruff check app tests scripts/upgrade_schema.py`
and `git diff --check` passed. OpenAPI was regenerated after the final route changes.
The PostgreSQL test container was disposable; no hosted data was modified.
