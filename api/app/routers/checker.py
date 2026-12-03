"""C1/C2 scam checker: paste anything, check every identifier inside it."""

import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai import extractor, scam_check
from app.ai.scam_assistant import assistant_reply
from app.db import get_db
from app.enums import EntityType, Verdict
from app.models import Entity, Suspect
from app.rate_limit import ai_limit, checker_limit
from app.schemas import (
    AiCheck,
    AskRequest,
    AskResponse,
    CheckRequest,
    CheckResponse,
    IdentifierVerdict,
    ScamAssistantRequest,
    ScamAssistantResponse,
)

router = APIRouter(prefix="/checker", tags=["scam-checker"], dependencies=[Depends(checker_limit)])

MIN_REPORTS_FOR_SCAM = 3

# Message-level red flags (plain-language reasons shown to the user).
RED_FLAGS: list[tuple[str, str]] = [
    (r"\bkyc\b|pan (card )?update|account (will be )?(blocked|suspended)",
     "Threatens to block your account unless you update KYC"),
    (r"registration fee|security deposit|pay .* to (start|join)", "Asks you to pay to get a job"),
    (r"work from home|part[- ]time|daily (income|earning)|like (youtube )?videos",
     "Promises easy money for simple online tasks"),
    (r"\botp\b", "Mentions an OTP. No bank or police officer will ask for your OTP"),
    (r"anydesk|teamviewer|quicksupport|screen ?share", "Asks you to install a remote-access app"),
    (r"lottery|lucky draw|kbc|you have won", "Says you won a prize you never entered"),
    (r"digital arrest|cbi|narcotics|customs|money laundering|arrest warrant",
     "Claims police or CBI action over a call. Police never arrest anyone over video call"),
    (r"urgent|immediately|within \d+ (hours|minutes)|last chance", "Pushes you to act urgently"),
    (r"\.apk\b", "Asks you to install an app from a link (APK)"),
    (r"(double|guaranteed) (your )?(money|returns)|\d+% (daily|weekly) returns",
     "Promises guaranteed or very high returns"),
]

# TODO(codex, C3): replace with app/intel/url_intel.py (WHOIS age, lookalike, TLS, redirects).
def url_reasons(url: str) -> list[str]:
    try:
        from app.intel.url_intel import analyse  # type: ignore[import-not-found]
    except ImportError:
        return []
    return analyse(url)


@router.post("/check", response_model=CheckResponse)
def check(body: CheckRequest, db: Session = Depends(get_db)):
    return _check_text(body.text, db)


def _check_text(text: str, db: Session, *, use_ai: bool = True) -> CheckResponse:
    identifiers: list[IdentifierVerdict] = []

    for etype, value in extractor.extract_entities(text):
        suspect = db.scalars(
            select(Suspect).where(Suspect.type == etype, Suspect.value == value)
        ).first()
        complaints = db.scalar(
            select(func.count(func.distinct(Entity.complaint_id)))
            .where(Entity.type == etype, Entity.value == value)
        ) or 0
        reports = suspect.report_count if suspect else 0
        reasons = []
        if reports:
            reasons.append(f"Reported {reports} time{'s' if reports != 1 else ''} on the "
                           "Report Suspect registry")
        if complaints:
            reasons.append(f"Appears in {complaints} cyber-crime complaint"
                           f"{'s' if complaints != 1 else ''}")
        if etype == EntityType.URL:
            reasons += url_reasons(value)

        # A complaint is a filed police record; registry reports are unverified, so one or two
        # (possibly malicious) reports only make an identifier "suspicious".
        if complaints or reports >= MIN_REPORTS_FOR_SCAM:
            verdict = Verdict.REPORTED_SCAM
        elif reasons:
            verdict = Verdict.SUSPICIOUS
        else:
            verdict = Verdict.SAFE
            reasons.append("No reports found. This does not prove it is safe")
        identifiers.append(IdentifierVerdict(
            type=etype, value=value, verdict=verdict, report_count=reports,
            complaint_count=complaints, reasons=reasons,
        ))

    flags = [reason for pattern, reason in RED_FLAGS if re.search(pattern, text, re.IGNORECASE)]
    # Return the AI answer separately from rule and registry reasons.
    ai = scam_check.assess(text) if use_ai else None

    if any(i.verdict == Verdict.REPORTED_SCAM for i in identifiers):
        verdict = Verdict.REPORTED_SCAM
    # The AI can raise the verdict to "suspicious" but never to "reported scam": that needs
    # real reports or complaints.
    elif (flags or any(i.verdict == Verdict.SUSPICIOUS for i in identifiers)
          or (ai and ai["risk"] != "low")):
        verdict = Verdict.SUSPICIOUS
    else:
        verdict = Verdict.SAFE

    reasons = [f"{i.value}: {i.reasons[0]}" for i in identifiers
               if i.verdict != Verdict.SAFE] + flags
    if verdict == Verdict.SAFE:
        reasons.append("Nothing matched our scam reports or warning signs. Stay careful.")
    return CheckResponse(verdict=verdict, reasons=reasons, identifiers=identifiers,
                         ai=AiCheck(**ai) if ai else None)


@router.post("/ask", response_model=AskResponse)
def ask(body: AskRequest):
    """C1: follow-up question about a checked message, answered by the AI assistant."""
    out = scam_check.ask(body.message, [t.model_dump() for t in body.history], body.question)
    if out is None:
        raise HTTPException(503, "The AI assistant is not available right now")
    return out


@router.post("/assistant", response_model=ScamAssistantResponse, dependencies=[Depends(ai_limit)])
def assistant(body: ScamAssistantRequest, db: Session = Depends(get_db)):
    """Assess a user-selected screen excerpt and their follow-up messages."""
    text = "\n".join([body.screen_text, *body.messages]).strip()
    result = _check_text(text, db, use_ai=False)
    guidance, question = assistant_reply(body, result)
    return ScamAssistantResponse(
        verdict=result.verdict, reasons=result.reasons, guidance=guidance, question=question,
    )
