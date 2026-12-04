<div align="center">

# 🛡️ Cyber Suraksha 2.0

**Report cyber fraud in minutes, in your own language.<br>Every complaint gets an owner and a deadline, and climbs the chain of command when nobody acts.**

A reimagining of India's National Cyber Crime Reporting Portal ([cybercrime.gov.in](https://cybercrime.gov.in)).

### 🏆 Winner · 1st place, Shubharambh Hackathon 2026–27
<sub>Inter-collegiate fest, St. Arnold's Night Degree College of Arts & Commerce, Mumbai (affiliated to the University of Mumbai)</sub>

![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Web-Next.js%2015-000000?logo=nextdotjs&logoColor=white)
![Flutter](https://img.shields.io/badge/Mobile-Flutter-02569B?logo=flutter&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/DB-PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/API%20tests-136%20passing-2EA44F)
![Languages](https://img.shields.io/badge/languages-7-F08A24)

**[📊 Pitch deck (.pptx)](docs/pitch/Cyber-Suraksha-2.0-pitch.pptx)** · **[📄 Pitch deck (PDF)](docs/pitch/Cyber-Suraksha-2.0-pitch.pdf)** · **[🎬 Demo script](docs/demo/DEMO_SCRIPT.md)** · **[🔐 Security self-pentest](docs/SECURITY_SELF_PENTEST.md)**

<img src="docs/win/team.jpg" alt="The team receiving the first-place trophy and certificates at Shubharambh" width="560">&nbsp;<img src="docs/win/trophy.jpg" alt="First-place trophy and certificate of achievement" width="210">

</div>

---

## The problem

Ramesh, a 52-year-old shopkeeper in Nashik who speaks Marathi, gets a call saying his SBI KYC has expired. He shares an OTP and ₹40,000 is gone. The first hour is when a bank can still freeze that money, and today it's usually lost:

- **A long, English-first form.** Panicked victims pick the wrong category and type evidence by hand on a phone.
- **The golden hour slips away.** A fresh money loss isn't treated as urgent, and the 1930 helpline can be hard to reach.
- **Nobody visibly owns the case.** Status labels are vague, with no named owner and no deadline.
- **Silence has no consequence.** A complaint can sit idle at a station and nobody is held to account.

## What we built

Six modules that take a victim from "I've been scammed" to "someone senior knows my case is late".

| | Module | What it does |
| --- | --- | --- |
| **A** | **Guided filing** | Chat-style questions instead of a long form, typed or spoken in 7 languages. AI suggests the crime category with a confidence score; UPI IDs, phone numbers, UTRs and amounts are pulled from the story and from screenshots. Every file gets a SHA-256 fingerprint. |
| **B** | **Golden Hour mode** | A fresh money loss gets a 30-minute acknowledgement deadline (instead of 24 h) and a pre-filled bank-hold request at the moment of filing. One tap to call 1930. |
| **C** | **Scam checker** | Paste an SMS, number, UPI ID or link and get *Safe / Suspicious / Reported scam* with the warning signs. One tap to report a suspect; it takes 3 reports to brand a number a scam. |
| **D** | **Live tracker** | Who owns the case right now, a live countdown to their deadline, every step and escalation, and a "Request escalation" button after a breach. |
| **E** | **Officer console** | One prioritised queue of every open case in the officer's area (Golden Hour first, then nearest deadline), an escalation queue and an accountability ranking. |
| **F** | **Public dashboard** | Anonymised complaint counts, response times and missed deadlines, state by state, plus this week's top scam types. |

### The escalation engine

No complaint can sit unanswered. If the owner doesn't act in time, the case moves up a level automatically, and the citizen is told.

| Level | Owner | Deadline (normal · Golden Hour) |
| --- | --- | --- |
| L0 | Station investigating officer | 24 h · 30 min |
| L1 | Station in-charge (SHO) | 24 h · 1 h |
| L2 | District SP / DCP Cyber (also alerted by email) | 48 h · 2 h |
| L3 | State nodal officer | 72 h · 4 h |
| L4 | I4C, Ministry of Home Affairs | monitoring |

- **Only real action resets the clock:** an action code plus a note. Opening the case doesn't count.
- **Warned before it breaches:** the owner at 50% and 80% of the time, their senior copied at 80%.
- **Every miss is on the record:** an append-only missed-deadline report (who, how late, what they did, which warnings they ignored) goes to the new owner. It can't be edited or deleted, even at database level.
- Deadlines are our proposal and configurable per state. **Demo mode** turns hours into seconds so judges can watch a case climb live.

## Screenshots

<table>
<tr>
<td align="center"><img src="docs/screenshots/citizen-home.jpg" width="200" alt="Citizen home screen"><br><sub>Citizen home</sub></td>
<td align="center"><img src="docs/screenshots/guided-filing.jpg" width="200" alt="Guided filing with AI category suggestion"><br><sub>Guided filing</sub></td>
<td align="center"><img src="docs/screenshots/tracker.jpg" width="200" alt="Live tracker with owner and countdown"><br><sub>Live tracker</sub></td>
<td align="center"><img src="docs/screenshots/scam-checker.jpg" width="200" alt="Scam checker verdict"><br><sub>Scam checker</sub></td>
</tr>
</table>

| Officer console | Case view and missed-deadline reports |
| --- | --- |
| <img src="docs/screenshots/officer-console.jpg" alt="Officer console with prioritised queue"> | <img src="docs/screenshots/officer-case.jpg" alt="Officer case view with AI summary and missed-deadline reports"> |

<p align="center"><img src="docs/screenshots/public-dashboard.jpg" width="720" alt="Public accountability dashboard"><br><sub>Public dashboard</sub></p>

## Built for every Indian, on any phone

- **7 languages, the whole interface:** English, हिन्दी, मराठी, தமிழ், বাংলা, తెలుగు, ગુજરાતી.
- **Speak instead of typing:** voice input in all 7 languages, transcribed by Whisper on our own server, so recordings never go to an outside service.
- **Accessible by design:** large text, high contrast, screen-reader labels and keyboard use.
- **Any phone, any connection:** an installable web app that opens offline, plus native iOS and Android apps.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Citizen web app<br/>Next.js PWA]
    M[iOS / Android app<br/>Flutter]
    O[Police & bank console<br/>Next.js]
  end
  subgraph Core["FastAPI back end"]
    D[Domain layer<br/>state machine · deadlines · escalation]
    S[Escalation scheduler<br/>every 30 s]
    A[Auth<br/>role + jurisdiction]
  end
  subgraph Data["Data and AI"]
    P[(PostgreSQL<br/>append-only audit log, RLS)]
    L[AI: local Gemma → Claude → rules]
    V[Whisper speech-to-text · OCR]
  end
  W & M & O --> A --> D
  S --> D
  D --> P
  D --> L
  D --> V
```

- **One rulebook.** Every status change goes through one state machine in `api/app/domain/`, so the citizen's tracker, the officer's screen and the audit log always agree.
- **AI that never blocks a victim.** A local open model (Gemma) is tried first, Claude second, and plain rules last. Every AI feature has a non-AI fallback, and citizen text is fenced off in every prompt so it can't steer the model.

## Security

We attacked our own build before the demo with gitleaks, nuclei and OWASP ZAP. Full write-up: [`docs/SECURITY_SELF_PENTEST.md`](docs/SECURITY_SELF_PENTEST.md).

| Severity | Found | Fixed |
| --- | --- | --- |
| Critical | React Server Components flaw (CVE-2025-55182) | Upgraded Next.js and React; re-scan clean |
| High | Image library vulnerabilities | Patched |
| Medium | Oversized IDs crashed a request | Rejected cleanly, with a test |
| Low | Missing security headers | Strict headers, including CSP |
| Secrets | 0 in the full git history | Pre-commit hook blocks new ones |

Also built in: append-only audit log enforced by database triggers, role and jurisdiction checks on every route plus row-level security, masked phone and account numbers, rate limits, and evidence bound to the person who uploaded it.

## Run it

### Everything at once (Docker)

```bash
docker compose up --build
```

Web on http://localhost:3000, API docs on http://localhost:8000/docs. The database is seeded with demo users and cases on start. If those ports are taken:

```bash
API_PORT=8800 WEB_PORT=3300 docker compose up --build
```

Stop and wipe the demo database:

```bash
docker compose down -v
```

### Back end only (from `api/`)

```bash
uv sync
```

```bash
uv run uvicorn app.main:app --reload
```

```bash
uv run pytest -q
```

AI keys are optional: without `ANTHROPIC_API_KEY` (or a local Gemma at `LOCAL_LLM_URL`) the rule-based fallbacks answer. See [`api/.env.example`](api/.env.example) for every setting and [`api/README.md`](api/README.md) for voice input and Postgres hardening.

### Web and mobile

- Web: [`web/README.md`](web/README.md). Demo mode keeps a persona switcher, so you can act as the citizen, an officer, the bank or the admin.
- Mobile: [`mobile/README.md`](mobile/README.md). The Flutter app wraps the web app and adds native microphone recording.

## Repository layout

```
api/       FastAPI back end: domain rules, escalation engine, AI, tests
web/       Next.js citizen PWA and police / bank console
mobile/    Flutter iOS and Android app
docs/      pitch deck, demo script, security pentest, tickets, screenshots
```

Product spec: the PRD PDF in the repo root. Contributor rules: [`AGENTS.md`](AGENTS.md).

## How we built it

- **Contract first.** The PRD became an OpenAPI spec and a typed client, so the web app and the API were built in parallel.
- **Right tool, right job.** Claude handled the escalation engine, AI prompts and security review; Codex took well-defined tickets, one branch each.
- **No unread code merges.** A person read every diff, and the tests had to pass before anything reached `main`.

---

<div align="center"><sub>Made in Mumbai for Shubharambh 2026–27 · Every complaint has an owner and a deadline.</sub></div>
