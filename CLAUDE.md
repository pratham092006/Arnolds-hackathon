@AGENTS.md

## Claude-specific

- Claude owns the stateful/tricky parts: `api/app/domain/` (escalation engine, state machine,
  SLA rules), AI prompt + schema design in `api/app/ai/`, auth, and security review of every
  Codex PR before merge.
- When reviewing a Codex PR, check: domain rules bypassed in a router, missing auth/role
  dependency, PII not masked, raw user text sent to the LLM without tags, missing tests,
  `openapi.json` not regenerated.
