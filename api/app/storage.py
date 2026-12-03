"""Private local evidence storage. Files are served only by authorised API handlers.

Replace this interface with Supabase private buckets and 300-second signed URLs
for hosted deployments. This directory must never be mounted as static content.
"""

import hashlib
import os
from pathlib import Path


def root() -> Path:
    return Path(
        os.environ.get("EVIDENCE_STORAGE_DIR", Path(__file__).resolve().parents[1] / "uploads")
    )


def put(data: bytes, extension: str) -> str:
    digest = hashlib.sha256(data).hexdigest()
    directory = root()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    key = f"{digest}.{extension}"
    path = directory / key
    try:
        with path.open("xb") as stream:
            stream.write(data)
        path.chmod(0o600)
    except FileExistsError:
        if path.read_bytes() != data:
            raise ValueError("Stored evidence integrity mismatch") from None
    return key


def read(key: str, digest: str) -> bytes:
    if Path(key).name != key or not key.startswith(digest + "."):
        raise ValueError("Invalid storage key")
    data = (root() / key).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Stored evidence integrity mismatch")
    return data
