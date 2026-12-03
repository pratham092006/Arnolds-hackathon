"""The single state machine every status change goes through.

The tracker, the officer dashboard and the audit log all read the same case_events rows,
so they cannot disagree.
"""

from app.enums import ActionCode as A
from app.enums import Status as S


class InvalidTransition(ValueError):
    pass


_OPEN = {S.ASSIGNED, S.UNDER_INVESTIGATION, S.ACTION_TAKEN}

# action -> (allowed from-statuses, to-status). to-status None = status unchanged.
TRANSITIONS: dict[A, tuple[set[S], S | None]] = {
    A.SUBMIT: (set(), S.SUBMITTED),
    A.AUTO_ASSIGN: ({S.SUBMITTED}, S.ASSIGNED),
    A.ACKNOWLEDGE: ({S.ASSIGNED, S.UNDER_INVESTIGATION}, S.UNDER_INVESTIGATION),
    A.UNDER_REVIEW: (_OPEN, S.UNDER_INVESTIGATION),
    A.BANK_CONTACTED: (_OPEN, S.UNDER_INVESTIGATION),
    A.FIR_REGISTERED: (_OPEN, S.UNDER_INVESTIGATION),
    A.SUSPECT_ACCOUNT_FROZEN: (_OPEN, S.UNDER_INVESTIGATION),
    A.ACTION_TAKEN: (_OPEN, S.ACTION_TAKEN),
    A.INFO_REQUESTED: (_OPEN, S.INFO_REQUESTED),
    A.INFO_PROVIDED: ({S.INFO_REQUESTED}, S.UNDER_INVESTIGATION),
    A.CLOSE: ({S.UNDER_INVESTIGATION, S.ACTION_TAKEN}, S.CLOSED),
    A.AUTO_CLOSE: ({S.INFO_REQUESTED}, S.CLOSED),
    A.REOPEN: ({S.CLOSED}, S.UNDER_INVESTIGATION),
    A.ASSIGN_IO: (_OPEN, S.ASSIGNED),
    A.ESCALATED: (_OPEN | {S.SUBMITTED}, None),
    A.CITIZEN_ESCALATION: (_OPEN, None),
}

OFFICER_ACTIONS = {
    A.ACKNOWLEDGE,
    A.UNDER_REVIEW,
    A.BANK_CONTACTED,
    A.FIR_REGISTERED,
    A.SUSPECT_ACCOUNT_FROZEN,
    A.ACTION_TAKEN,
    A.INFO_REQUESTED,
    A.CLOSE,
}


def next_status(current: str | None, action: A) -> S:
    """Return the status after `action`, or raise InvalidTransition."""
    if action == A.SUBMIT:
        if current is not None:
            raise InvalidTransition("case already submitted")
        return S.SUBMITTED
    if current is None:
        raise InvalidTransition(f"{action} cannot start a case")
    cur = S(current)
    if action not in TRANSITIONS:
        # Informational events (view, warnings, reminders) never change status.
        return cur
    allowed, to = TRANSITIONS[action]
    if cur not in allowed:
        raise InvalidTransition(f"cannot {action} a case that is {cur}")
    return to or cur
