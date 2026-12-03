from fastapi import HTTPException

from app.domain.cases import PermissionDenied, RuleViolation
from app.domain.state_machine import InvalidTransition


def domain_errors(fn):
    """Run a domain call, mapping rule/transition errors to 409 and permission errors to 403."""
    try:
        return fn()
    except (RuleViolation, InvalidTransition) as e:
        raise HTTPException(409, str(e)) from e
    except PermissionDenied as e:
        raise HTTPException(403, str(e)) from e
