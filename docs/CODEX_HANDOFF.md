# Codex parallel work

Read the full 18-page Cyber Suraksha PRD on 3 December 2026.

Codex is working on these isolated files so Claude can continue the API, schemas,
state machine, escalation worker and AI classifier without overlapping edits:

- `api/app/seed.py`: repeatable synthetic demo fixtures (3 states, 6 districts,
  12 stations, 30 officers, 50 complaints and 200 suspects).
- `api/app/ocr.py`: bounded offline Tesseract / pdftotext wrapper with SHA-256
  evidence metadata and explicit unavailable/error results.
- `api/tests/test_seed.py` and `api/tests/test_ocr.py`: verification of those modules.

Claude owns HTTP routes and their contract. Pratam owns the citizen frontend.
Do not commit, merge, reset or switch the shared checkout while another tool is working.
The PRD requires human review and passing tests before merging AI-written code.

Integration and validation details will be added here when these modules are ready.
