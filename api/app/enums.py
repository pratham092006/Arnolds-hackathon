from enum import IntEnum, StrEnum


class Role(StrEnum):
    CITIZEN = "citizen"
    IO = "io"  # station investigating officer (L0)
    SHO = "sho"  # station in-charge (L1)
    SP = "sp"  # district SP / DCP Cyber (L2)
    STATE_NODAL = "state_nodal"  # L3
    I4C_ADMIN = "i4c_admin"  # L4
    BANK = "bank"


OFFICER_ROLES = {Role.IO, Role.SHO, Role.SP, Role.STATE_NODAL, Role.I4C_ADMIN}
SUPERVISOR_ROLES = {Role.SHO, Role.SP, Role.STATE_NODAL, Role.I4C_ADMIN}


class Level(IntEnum):
    L0_STATION_IO = 0
    L1_SHO = 1
    L2_DISTRICT_SP = 2
    L3_STATE_NODAL = 3
    L4_I4C = 4


LEVEL_ROLE = {
    Level.L0_STATION_IO: Role.IO,
    Level.L1_SHO: Role.SHO,
    Level.L2_DISTRICT_SP: Role.SP,
    Level.L3_STATE_NODAL: Role.STATE_NODAL,
    Level.L4_I4C: Role.I4C_ADMIN,
}

LEVEL_LABEL = {
    Level.L0_STATION_IO: "Station IO",
    Level.L1_SHO: "Station in-charge (SHO)",
    Level.L2_DISTRICT_SP: "District SP Cyber",
    Level.L3_STATE_NODAL: "State nodal officer",
    Level.L4_I4C: "I4C (MHA)",
}


class Status(StrEnum):
    SUBMITTED = "submitted"
    ASSIGNED = "assigned"
    UNDER_INVESTIGATION = "under_investigation"
    INFO_REQUESTED = "info_requested"  # clock paused, waiting on the citizen
    ACTION_TAKEN = "action_taken"
    CLOSED = "closed"


class ActionCode(StrEnum):
    BANK_HOLD_UPDATE = "bank_hold_update"
    LOW_RATING_REVIEW = "low_rating_review"
    FEEDBACK = "feedback"
    # Officer actions that count as a real reply (rule 1) when they carry a note
    ACKNOWLEDGE = "acknowledge"
    BANK_CONTACTED = "bank_contacted"
    FIR_REGISTERED = "fir_registered"
    SUSPECT_ACCOUNT_FROZEN = "suspect_account_frozen"
    INFO_REQUESTED = "info_requested"
    UNDER_REVIEW = "under_review"
    ACTION_TAKEN = "action_taken"
    CLOSE = "close"
    ASSIGN_IO = "assign_io"  # higher level assigns a new IO -> de-escalation (rule 7)

    # Citizen actions
    SUBMIT = "submit"
    INFO_PROVIDED = "info_provided"
    CITIZEN_ESCALATION = "citizen_escalation"
    REOPEN = "reopen"

    # System events (never reset the clock)
    VIEW = "view"
    AUTO_ASSIGN = "auto_assign"
    SLA_WARNING = "sla_warning"
    SLA_BREACH = "sla_breach"
    ESCALATED = "escalated"
    GAMING_ALERT = "gaming_alert"
    CITIZEN_REMINDER = "citizen_reminder"
    AUTO_CLOSE = "auto_close"


# Rule 1: only these reset the SLA clock, and only with a note.
CLOCK_RESET_ACTIONS = {
    ActionCode.ACKNOWLEDGE,
    ActionCode.BANK_CONTACTED,
    ActionCode.FIR_REGISTERED,
    ActionCode.SUSPECT_ACCOUNT_FROZEN,
    ActionCode.UNDER_REVIEW,
    ActionCode.ACTION_TAKEN,
}

# Actions that count as real progress for the anti-gaming check (rule 2).
PROGRESS_ACTIONS = CLOCK_RESET_ACTIONS - {ActionCode.UNDER_REVIEW, ActionCode.ACKNOWLEDGE}


class EntityType(StrEnum):
    UPI = "upi"
    PHONE = "phone"
    URL = "url"
    ACCOUNT = "account"
    TXN_ID = "txn_id"
    EMAIL = "email"


class Verdict(StrEnum):
    SAFE = "safe"
    SUSPICIOUS = "suspicious"
    REPORTED_SCAM = "reported_scam"
