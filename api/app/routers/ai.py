from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from app.ai import classifier, extractor
from app.auth import current_user
from app.rate_limit import ai_limit
from app.schemas import ClassifyRequest, ClassifyResponse, ExtractRequest, ExtractResponse

router = APIRouter(prefix="/ai", tags=["ai"], dependencies=[Depends(current_user), Depends(ai_limit)])


@router.post("/classify", response_model=ClassifyResponse)
async def classify(body: ClassifyRequest):
    """A2: suggest a category for the victim's story. The user may override it."""
    return await run_in_threadpool(classifier.classify, body.text)


@router.post("/extract", response_model=ExtractResponse)
async def extract(body: ExtractRequest):
    """A3: pull UPI IDs, phones, URLs, UTRs and amounts out of OCR text or a pasted message."""
    return await run_in_threadpool(extractor.extract, body.text)
