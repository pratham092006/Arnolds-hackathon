"""Offline evidence reader; external commands never receive a user-provided path.

Tesseract and pdftotext are optional system executables. Failures remain explicit;
no text or extracted financial fields are fabricated. Run blocking work in a worker
thread when called from an async HTTP handler.
"""

import hashlib
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from app.clock import utcnow

MAX_BYTES = 10 * 1024 * 1024
TIMEOUT_SECONDS = 20
SUPPORTED_LANGUAGES = {"eng", "hin", "mar", "tam", "ben", "tel", "guj"}


class OCRError(ValueError):
    """Unreadable or unsupported evidence."""


class OCRUnavailable(OCRError):
    """Optional system OCR executable or language pack is unavailable."""


@dataclass(frozen=True)
class OCRResult:
    text: str
    sha256: str
    size_bytes: int
    mime_type: str
    uploaded_at: datetime
    engine: str


def _mime(data: bytes) -> str:
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith((b"II*\x00", b"MM\x00*")):
        return "image/tiff"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    raise OCRError("Supported evidence: PNG, JPEG, TIFF, WebP or text-based PDF")


def read_evidence(data: bytes, *, language: str = "eng") -> OCRResult:
    """Read at most 10 MiB; hash the original bytes, not an OCR transformation.

    PDFs use pdftotext (first 20 pages). Scanned PDFs require image conversion before
    this wrapper and are reported explicitly when no embedded text is found.
    """
    if not data:
        raise OCRError("Evidence is empty")
    if len(data) > MAX_BYTES:
        raise OCRError("Evidence exceeds the 10 MiB limit")
    if not language or not set(language.split("+")).issubset(SUPPORTED_LANGUAGES):
        raise OCRError("Unsupported OCR language")
    mime = _mime(data)
    engine = "pdftotext" if mime == "application/pdf" else "tesseract"
    executable = shutil.which(engine)
    if executable is None:
        raise OCRUnavailable(f"Install {engine} to read this evidence")
    uploaded_at = utcnow()
    with tempfile.TemporaryDirectory(prefix="cyber-ocr-") as directory:
        path = Path(directory) / "evidence"
        path.write_bytes(data)
        command = (
            [executable, "-f", "1", "-l", "20", "-layout", str(path), "-"]
            if engine == "pdftotext"
            else [executable, str(path), "stdout", "-l", language]
        )
        try:
            result = subprocess.run(
                command,
                capture_output=True,
                timeout=TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise OCRError("Evidence reading timed out") from exc
        except OSError as exc:
            raise OCRUnavailable(f"Could not start {engine}") from exc
        if result.returncode:
            if b"Failed loading language" in result.stderr:
                raise OCRUnavailable("Install the requested Tesseract language pack")
            raise OCRError("Evidence could not be decoded")
        text = result.stdout.decode("utf-8", errors="replace").strip()
        if not text:
            raise OCRError("No readable text found; use a clearer screenshot or text-based PDF")
    return OCRResult(
        text=text,
        sha256=hashlib.sha256(data).hexdigest(),
        size_bytes=len(data),
        mime_type=mime,
        uploaded_at=uploaded_at,
        engine=engine,
    )
