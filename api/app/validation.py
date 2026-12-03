"""ID bounds shared by request schemas and HTTP path parameters.

PostgreSQL ORM primary keys use INTEGER (signed 32 bit). Reject invalid identifiers
before a database adapter can overflow; SQLite accepts a wider numeric range.
"""

from typing import Annotated

from fastapi import Path
from pydantic import Field

MAX_DATABASE_ID = 2**31 - 1
DatabaseId = Annotated[int, Field(ge=1, le=MAX_DATABASE_ID)]
PathId = Annotated[int, Path(ge=1, le=MAX_DATABASE_ID)]
