# Cyber Suraksha 2.0

> 🏆 **Winner: 1st place, Shubharambh Hackathon 2026–27** (inter-collegiate fest, St. Arnold's Night Degree College of Arts & Commerce, Mumbai)

Report cyber fraud in minutes, in your own language. Every complaint gets an owner and a deadline, and escalates automatically when nobody acts. A reimagining of cybercrime.gov.in.

<p align="center">
  <img src="docs/win/team.jpg" alt="The team receiving the first-place trophy and certificates at Shubharambh" width="640">
  &nbsp;
  <img src="docs/win/trophy.jpg" alt="First-place trophy and certificate of achievement" width="240">
</p>

## What's inside

| Module | What it does |
| --- | --- |
| A · Guided filing | Chat-style complaint in 7 languages, typed or spoken; AI suggests the category and fills in evidence |
| B · Golden Hour mode | Fresh money loss gets short deadlines and an instant bank-hold request |
| C · Scam checker | Paste an SMS, number, UPI ID or link and get a verdict with reasons |
| D · Live tracker | Who has the case, how long they have, and every step so far |
| E · Officer console | Prioritised queue of every case in the officer's area, escalations and accountability |
| F · Public dashboard | Anonymised response times and missed deadlines, state by state |

## Layout

- `api/`: FastAPI back end (domain rules, escalation engine, AI with fallbacks). See [`api/README.md`](api/README.md).
- `web/`: Next.js citizen PWA and police/bank console.
- `mobile/`: Flutter iOS/Android app with native voice input.
- `docs/`: tickets, demo notes and the security self-pentest.

## Run it

```bash
docker compose up --build
```

Web on http://localhost:3000, API docs on http://localhost:8000/docs. Product spec: the PRD PDF in the repo root; contributor rules in [`AGENTS.md`](AGENTS.md).
