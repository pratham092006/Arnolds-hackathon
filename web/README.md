# Cyber Suraksha 2.0: web (Next.js)

Front end for the Shubharambh Hackathon 2026 project. See the PRD for the feature IDs (A1, B2, D3 …).

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

With no `NEXT_PUBLIC_API_URL` set, the citizen app runs on an in-browser mock (classifier, extraction, escalation engine), so it works before the API is ready. Set `NEXT_PUBLIC_API_URL=http://localhost:8000` in `web/.env.local` to use the FastAPI back end.

## Folder ownership (to avoid merge conflicts)

Each person edits **only their own folders**. Shared files change rarely, and only after a quick message in the team chat.

| Area | Owner | Folders |
|---|---|---|
| Citizen PWA: complaint flow, tracker, scam checker | Pratham | `src/app/(citizen)/**`, `src/citizen/**` |
| Officer, supervisor and bank console, public dashboard | Member 3 | `src/app/(officer)/**`, `src/officer/**` (e.g. routes `/officer`, `/bank`, `/dashboard`) |
| Back end, AI, escalation worker | Joshua | `/api/**` (repo root) |
| **Shared** (ask first) | everyone | `src/app/layout.tsx`, `src/app/globals.css`, `package.json`, `package-lock.json`, `next.config.ts` |

Rules:
- Route groups `(citizen)` and `(officer)` each have their own `layout.tsx`, so nobody needs to touch the root layout.
- **Don't reuse a route path** another group already has. Citizen owns `/`, `/report`, `/track`, `/check`.
- Need a citizen type or helper? Import it from `@/citizen/lib/...` rather than copying it, and ask Pratham before changing it.
- **Dependencies:** one person adds packages at a time and pushes `package.json` + `package-lock.json` immediately. If the lockfile conflicts, take either side and run `npm install` again.
- **Branches:** one branch per feature ID, e.g. `feat/A1-intake`. Pull `main` before starting, and merge small branches often.

## Connecting to the API (Joshua's FastAPI back end)

```bash
# terminal 1 (api/)
uv sync && uv run python -m app.seed
CORS_ORIGINS=http://localhost:3000 uv run uvicorn app.main:app --reload
# terminal 2 (web/): put these in web/.env.local
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_DEMO_USER_ID=36    # seeded citizen "Demo Ramesh" (sent as X-Demo-User)
NEXT_PUBLIC_DEMO_ADMIN_ID=34   # seeded "Demo I4C Admin", used by the footer demo-mode toggle
```

The IDs depend on seed order; check with `select id, name from users`. `src/citizen/lib/api.ts` adapts the API shapes (`api/openapi.json`) to the UI types in `src/citizen/lib/types.ts`:

| UI call | API |
|---|---|
| classify | `POST /ai/classify {text}` (taxonomy keys mapped to UI categories) |
| evidence + extraction | OCR + SHA-256 on the device, then `POST /ai/extract {text}` |
| file complaint | `POST /complaints` |
| track by ack number | `GET /complaints` (ack → id), then `GET /complaints/{id}` |
| request escalation | `POST /complaints/{id}/escalate {reason}`; button state from `can_request_escalation` |
| SMS inbox | `GET /notifications` filtered by complaint |
| scam checker | `POST /checker/check {text}` |
| demo mode toggle | `PUT /admin/demo-mode` as the admin user |

**Not in the API yet (kept on the device for now):** evidence file upload (`evidence_ids` is sent empty), 1930 call-back request, Report Suspect, and the narrative/bank/UTR in the citizen view (bank and UTR are appended to the narrative, UTR is also sent as a `txn_id` entity).

## Demo mode

Use the footer toggle. It shrinks SLA hours to seconds, so judges can watch a Golden Hour case climb L0 → L1 → L2 live.
