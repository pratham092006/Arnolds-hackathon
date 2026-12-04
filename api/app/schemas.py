"""API contract. The front ends generate their TypeScript client from /openapi.json, so any
change here is a contract change: tell the front-end owners."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.enums import ActionCode, EntityType, Role, Status, Verdict
from app.validation import DatabaseId

# ---------------------------------------------------------------- shared


class EntityIO(BaseModel):
    type: EntityType
    value: str


class UserOut(BaseModel):
    id: int
    role: Role
    name: str
    phone_masked: str | None = None
    station_id: int | None = None
    district_id: int | None = None
    state_id: int | None = None


class CitizenLogin(BaseModel):
    phone: str = Field(pattern=r"^\+?[0-9]{10,15}$")
    name: str = Field(min_length=2, max_length=120)
    preferred_language: str = Field("en", max_length=8)


class OfficerOut(UserOut):
    station_name: str | None
    open_cases: int


class NotificationOut(BaseModel):
    id: int
    complaint_id: int | None
    channel: str
    message: str
    read: bool
    created_at: datetime


# ---------------------------------------------------------------- AI (A2, A3)


SpeechLanguage = Literal["en", "hi", "mr", "ta", "bn", "te", "gu"]


class SpeechTranscript(BaseModel):
    text: str
    language: SpeechLanguage


class ClassifyRequest(BaseModel):
    text: str = Field(min_length=10, max_length=8000)


class ClassifyResponse(BaseModel):
    category: str
    subcategory: str
    category_label: str
    subcategory_label: str
    confidence: float
    summary_en: str
    amount_lost: float | None
    transaction_time: str | None
    detected_language: str
    missing_info: list[str]
    source: str  # "llm" or "rules"


class ExtractRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20000, description="OCR text or pasted message")


class ExtractedFields(BaseModel):
    amount: float | None = None
    utr: str | None = None
    payer_vpa: str | None = None
    payee_vpa: str | None = None
    payee_name: str | None = None
    timestamp: str | None = None
    bank: str | None = None
    suspect_phone_numbers: list[str] = []
    suspect_urls: list[str] = []


class ExtractResponse(BaseModel):
    fields: ExtractedFields | None
    entities: list[EntityIO]
    amounts: list[float]
    source: str


# ---------------------------------------------------------------- complaints (citizen)


class ComplaintCreate(BaseModel):
    pincode: str | None = Field(None, pattern=r"^[1-9][0-9]{5}$")
    district_id: DatabaseId | None = None
    narrative: str = Field(min_length=10, max_length=8000)
    language: str = "en"
    # If the citizen accepted or overrode the AI suggestion, send it; otherwise the API classifies.
    category: str | None = None
    subcategory: str | None = None
    ai_confidence: float | None = None
    category_overridden: bool = False
    amount_lost: float = Field(default=0, ge=0)
    transaction_at: datetime | None = Field(None, description="UTC, naive or with offset")
    station_id: DatabaseId | None = None
    entities: list[EntityIO] = []
    evidence_ids: list[DatabaseId] = []


class TimelineStep(BaseModel):
    status: Status
    label: str
    done: bool
    current: bool
    at: datetime | None


class CaseEventOut(BaseModel):
    id: int
    action_code: str
    note: str | None
    actor_role: str | None  # None = system
    from_status: str | None
    to_status: str | None
    from_level: int | None
    to_level: int | None
    created_at: datetime


class SlaOut(BaseModel):
    due_at: datetime | None
    seconds_left: float | None
    paused: bool
    breached: bool
    phase: str  # "ack" or "action"
    golden_hour: bool


class BankHoldSummary(BaseModel):
    id: int
    status: str  # sent, received, on_hold, rejected
    victim_bank: str
    amount: float
    simulated: bool = True


class ComplaintOut(BaseModel):
    bank_hold: BankHoldSummary | None = None
    id: int
    ack_no: str
    status: Status
    category: str
    subcategory: str
    category_label: str
    subcategory_label: str
    ai_confidence: float
    ai_summary: str | None
    amount_lost: float
    golden_hour: bool
    transaction_at: datetime | None
    level: int
    level_label: str
    owner_label: str
    sla: SlaOut
    timeline: list[TimelineStep]
    escalation_history: list[CaseEventOut]
    events: list[CaseEventOut]
    entities: list[EntityIO]
    can_request_escalation: bool
    created_at: datetime


class InfoReply(BaseModel):
    note: str = Field(min_length=3, max_length=4000)


class EscalationRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=1000)


# ---------------------------------------------------------------- officer side (E1-E3)


class QueueItem(BaseModel):
    id: int
    ack_no: str
    status: Status
    subcategory_label: str
    amount_lost: float
    golden_hour: bool
    level: int
    sla: SlaOut
    citizen_phone_masked: str | None
    created_at: datetime
    owner_id: int | None = None
    owner_name: str | None = None
    mine: bool = False  # the requesting officer owns this case


class EscalationReportOut(BaseModel):
    """Missed-deadline report filed on every escalation (rule 8)."""

    id: int
    complaint_id: int
    ack_no: str
    kind: str  # "sla_breach" or "citizen_request"
    from_level: int
    to_level: int
    failed_officer_id: int | None
    failed_officer_name: str | None
    failed_officer_role: str | None
    failed_officer_station: str | None
    sent_to_id: int | None
    sent_to_name: str | None
    assigned_at: datetime | None
    sla_due_at: datetime | None
    overdue_minutes: float | None  # SLA minutes (demo-mode aware)
    acknowledged: bool
    actions_taken: int
    times_opened: int
    warnings_ignored: list[int]
    prior_misses: int
    reason: str
    golden_hour: bool
    amount_lost: float
    report_text: str
    created_at: datetime


class OfficerCaseOut(ComplaintOut):
    narrative: str
    citizen_name: str
    citizen_phone_masked: str | None
    owner_id: int | None
    owner_name: str | None
    contributors: list[UserOut]
    escalation_reports: list[EscalationReportOut]


class OfficerAccountability(BaseModel):
    officer_id: int
    name: str
    role: str
    station: str | None
    missed_deadlines: int  # automatic escalations charged to this officer
    citizen_escalations: int  # citizen-requested escalations while they owned the case
    golden_hour_misses: int
    worst_overdue_minutes: float | None
    last_miss_at: datetime | None


class AccountabilityOut(BaseModel):
    officers: list[OfficerAccountability]  # most missed deadlines first
    reports: list[EscalationReportOut]  # newest first, up to 50


class OfficerActionRequest(BaseModel):
    action_code: ActionCode
    note: str = Field(min_length=3, max_length=4000)


class AssignRequest(BaseModel):
    io_id: DatabaseId
    note: str = Field(min_length=3, max_length=1000)


class EscalationQueueItem(BaseModel):
    id: int
    ack_no: str
    subcategory_label: str
    golden_hour: bool
    level: int
    level_label: str
    owner_name: str | None
    breached_by: list[str]  # officers who let the SLA lapse
    escalated_at: datetime | None
    open_for_hours: float
    sla: SlaOut


# ---------------------------------------------------------------- scam checker (C1, C2)


class CheckRequest(BaseModel):
    text: str = Field(min_length=3, max_length=8000)


class IdentifierVerdict(BaseModel):
    type: EntityType
    value: str
    verdict: Verdict
    report_count: int
    complaint_count: int
    reasons: list[str]


class RedFlag(BaseModel):
    quote: str  # exact words from the checked message
    why: str


class AiCheck(BaseModel):
    risk: Literal["low", "medium", "high"]
    scam_type: str = ""
    red_flags: list[RedFlag] = []
    explanation: str  # in the language the user wrote in
    model: str  # backend that answered: local model name, "claude" or "cache"


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class AskRequest(BaseModel):
    message: str = Field(min_length=3, max_length=8000)  # the message that was checked
    history: list[ChatTurn] = Field(default=[], max_length=10)
    question: str = Field(min_length=1, max_length=500)


class AskResponse(BaseModel):
    answer: str
    model: str


class CheckResponse(BaseModel):
    verdict: Verdict
    reasons: list[str]
    identifiers: list[IdentifierVerdict]
    ai: AiCheck | None = None  # None when no AI backend was reachable


class ScamAssistantRequest(BaseModel):
    screen_text: str = Field(default="", max_length=2900)
    messages: list[
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    ] = Field(min_length=1, max_length=5)
    previous_question: str = Field(default="", max_length=250)


class ScamAssistantResponse(BaseModel):
    verdict: Verdict
    reasons: list[str]
    guidance: str
    question: str


# ---------------------------------------------------------------- admin / demo


class DemoMode(BaseModel):
    enabled: bool
    seconds_per_hour: float = Field(default=1.0, gt=0, le=3600)


class FastForwardIn(BaseModel):
    ack_no: str = Field(min_length=1, max_length=32)


class FastForwardOut(BaseModel):
    complaint_id: int
    ack_no: str
    from_level: int
    level: int


class ScanOut(BaseModel):
    escalated: list[int]
    warned: list[int]
    reminded: list[int]
    auto_closed: list[int]
