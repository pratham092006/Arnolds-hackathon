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

## API contract expected by the citizen app

`src/citizen/lib/api.ts` calls these endpoints when `NEXT_PUBLIC_API_URL` is set. Request and response shapes are in `src/citizen/lib/types.ts`.

| Method | Path | Body → Response |
|---|---|---|
| POST | `/ai/classify` | `{story, language}` → `Classification` |
| POST | `/ai/extract` | `{text}` → `ExtractedEvidence` |
| POST | `/evidence` | multipart `file`, `sha256` → `EvidenceFile` |
| POST | `/complaints` | `NewComplaintInput` → `Complaint` |
| GET | `/complaints/{ack_no}` | → `Complaint` |
| GET | `/complaints?phone=` | → `Complaint[]` |
| POST | `/complaints/{ack_no}/escalate` | `{reason}` → `Complaint` |
| POST | `/complaints/{ack_no}/callback` | → `Complaint` |
| GET | `/notifications?ack_no=` | → `Notification[]` |
| POST | `/scam-check` | `{input}` → `ScamCheckResult` |
| POST | `/suspects/report` | `{type, value, note}` → `{}` |

## Demo mode

Use the footer toggle. It shrinks SLA hours to seconds, so judges can watch a Golden Hour case climb L0 → L1 → L2 live.
