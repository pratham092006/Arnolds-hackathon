"""A3/A4 private evidence ingestion and verified downloads."""

from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app import storage
from app.ai import extractor
from app.auth import current_user, require_roles
from app.db import get_db
from app.enums import Role
from app.models import Complaint, Evidence, User
from app.ocr import MAX_BYTES, OCRError, OCRUnavailable, _mime, read_evidence
from app.rate_limit import evidence_limit
from app.routers.officer import _readable_case
from app.schemas import ExtractResponse
from app.validation import PathId

router = APIRouter(tags=["evidence"])
EXTENSIONS = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "application/pdf": "pdf",
}


class EvidenceOut(BaseModel):
    id: int
    file_name: str | None
    size_bytes: int | None
    mime_type: str | None
    sha256: str
    uploaded_at: datetime
    ocr_text: str | None
    extraction: ExtractResponse | None
    ocr_warning: str | None = None


def present(ev: Evidence, warning: str | None = None):
    return EvidenceOut(
        id=ev.id,
        file_name=ev.file_name,
        size_bytes=ev.size_bytes,
        mime_type=ev.mime_type,
        sha256=ev.sha256,
        uploaded_at=ev.uploaded_at,
        ocr_text=ev.ocr_text,
        extraction=ev.extracted_json,
        ocr_warning=warning,
    )


@router.post("/evidence", response_model=EvidenceOut, status_code=201,
             dependencies=[Depends(evidence_limit)])
async def upload_evidence(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.CITIZEN)),
):
    import hashlib

    data = bytearray()
    digest = hashlib.sha256()
    while chunk := await file.read(65536):
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Evidence exceeds 10 MiB")
        data.extend(chunk)
        digest.update(chunk)
    content = bytes(data)
    try:
        mime = _mime(content)
        if mime not in EXTENSIONS:
            raise OCRError("Unsupported evidence format")
    except OCRError as exc:
        raise HTTPException(415, str(exc)) from exc
    warning, text, extracted = None, None, None
    try:
        result = await run_in_threadpool(read_evidence, content)
        text = result.text
        extracted = await run_in_threadpool(extractor.extract, text[:20000])
    except (OCRUnavailable, OCRError) as exc:
        warning = str(exc)  # Keep original evidence even when OCR cannot read it.
    key = await run_in_threadpool(storage.put, content, EXTENSIONS[mime])
    ev = Evidence(
        uploaded_by_id=user.id,
        file_url=key,
        file_name=(file.filename or "evidence")[:255],
        size_bytes=len(content),
        mime_type=mime,
        sha256=digest.hexdigest(),
        ocr_text=text,
        extracted_json=extracted,
    )
    db.add(ev)
    db.commit()
    return present(ev, warning)


@router.get("/officer/cases/{complaint_id}/evidence", response_model=list[EvidenceOut])
def manifest(complaint_id: PathId, db: Session = Depends(get_db), user: User = Depends(current_user)):
    _readable_case(db, complaint_id, user)
    return [
        present(ev)
        for ev in db.scalars(select(Evidence).where(Evidence.complaint_id == complaint_id))
    ]


@router.get("/evidence/{evidence_id}/file")
def download(evidence_id: PathId, db: Session = Depends(get_db), user: User = Depends(current_user)):
    ev = db.get(Evidence, evidence_id)
    if ev is None:
        raise HTTPException(404, "Evidence not found")
    if ev.uploaded_by_id != user.id:
        case = db.get(Complaint, ev.complaint_id) if ev.complaint_id else None
        if case is None:
            raise HTTPException(404, "Evidence not found")
        if case.citizen_id != user.id:
            _readable_case(db, case.id, user)
    try:
        data = storage.read(ev.file_url, ev.sha256)
    except FileNotFoundError as exc:
        raise HTTPException(404, "Evidence file missing") from exc
    except ValueError as exc:
        raise HTTPException(409, "Evidence integrity check failed") from exc
    return Response(
        data,
        media_type=ev.mime_type,
        headers={"Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff"},
    )
