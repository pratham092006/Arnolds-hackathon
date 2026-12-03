# Cyber Suraksha 2.0: web (Next.js)

Front end for the Shubharambh Hackathon 2026 project. See the PRD for the feature IDs (A1, B2, D3 …).

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

The app needs the FastAPI back end running (see `api/`). It calls `NEXT_PUBLIC_API_URL`, or `http://localhost:8000` when that is unset; put it in `web/.env.local` to point elsewhere. There is no offline mock.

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
| evidence + extraction | SHA-256 on the device, upload to `POST /evidence` (PNG/JPEG/WebP/PDF); if the server can't OCR it, OCR runs on the device and the text goes to `POST /ai/extract` |
| file complaint | `POST /complaints` with `evidence_ids`, then `POST /complaints/{id}/bank-hold` for Golden Hour cases |
| track by ack number | `GET /complaints` (ack → id), then `GET /complaints/{id}` (bank hold status included) |
| request escalation | `POST /complaints/{id}/escalate {reason}`; button state from `can_request_escalation` |
| 1930 call-back | `POST /complaints/{id}/callback {phone}` |
| resolution feedback (D6) | `POST /complaints/{id}/feedback {rating, comment}` on closed cases |
| SMS inbox | `GET /notifications` filtered by complaint |
| scam checker | `POST /checker/check {text}`; Report Suspect is `POST /checker/report` |
| demo mode toggle | `PUT /admin/demo-mode` as the admin user |

**Still kept on the device:** the narrative, bank and UTR in the citizen view (the API's citizen view doesn't return them; bank and UTR are appended to the narrative, UTR is also sent as a `txn_id` entity), whether a call-back was booked, and the citizen's own rating (no GET for either).

## Officer console

`/officer` (queue), `/officer/case/{id}` (case view and actions),
`/officer/escalations` and `/officer/accountability` (supervisors), `/bank` (simulated fraud desk), and `/dashboard`
(public statistics). Incoming links to `/officer/cases/{id}` redirect to the canonical
case page. These routes share the authenticated staff layout; duplicate officer route
groups were consolidated during the merge. The public dashboard uses the citizen
layout and language selector, with state statistics and the scam trend feed. Demo mode includes all seeded investigating
officers so the persona picker can follow the station chosen by citizen routing.

## Staff authentication

Staff screens read `/auth/config` from the API before making private requests.
Demo mode keeps the persona switcher. When the API enables JWT authentication,
staff sign in with their administrator-provisioned Supabase email/password account;
requests and evidence downloads send the session Bearer token, never `X-Demo-User`.
The UI resolves identity and role from the API's verified `/me` response.
The public dashboard remains available without signing in.

For hosted staff sign-in, set `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` in the web build environment and configure the API's
matching `SUPABASE_JWT_SECRET`. The existing backend verifier supports HS256 tokens;
the Supabase project's signing configuration must match. Provision staff in Supabase
Auth and link their UUIDs to the appropriate `users.auth_uid` records through trusted
administration. Browser session tokens use sessionStorage and refresh through the
official Supabase client. Never expose service-role keys or signing secrets in web
environment variables. Docker accepts both public settings as build arguments;
the included Compose stack intentionally stays in local demo-auth mode.

Run `npm test` for authentication-header and out-of-order-response regressions
(Node 22.18+ supports the TypeScript test imports).



## Demo mode

Use the footer toggle. It shrinks SLA hours to seconds, so judges can watch a Golden Hour case climb L0 → L1 → L2 live.
