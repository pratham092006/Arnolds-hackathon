from fastapi import APIRouter, Depends, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.ai import classifier, extractor, transcription
from app.auth import current_user
from app.rate_limit import ai_limit
from app.schemas import (
    ClassifyRequest,
    ClassifyResponse,
    ExtractRequest,
    ExtractResponse,
    SpeechLanguage,
    SpeechTranscript,
)

router = APIRouter(prefix="/ai", tags=["ai"], dependencies=[Depends(current_user), Depends(ai_limit)])


@router.post("/classify", response_model=ClassifyResponse)
async def classify(body: ClassifyRequest):
    """A2: suggest a category for the victim's story. The user may override it."""
    return await run_in_threadpool(classifier.classify, body.text)


@router.post("/extract", response_model=ExtractResponse)
async def extract(body: ExtractRequest):
    """A3: pull UPI IDs, phones, URLs, UTRs and amounts out of OCR text or a pasted message."""
    return await run_in_threadpool(extractor.extract, body.text)

@router.post("/transcribe/{language}", response_model=SpeechTranscript)
async def transcribe(language: SpeechLanguage, file: UploadFile):
    """A5: transcribe a short recording in one of the app's languages into an editable draft.

    The phone app's in-app browser has no speech recognition, so every language is recorded
    on the device and transcribed here with Whisper.
    """
    wav = await file.read(transcription.MAX_AUDIO_BYTES + 1)
    if len(wav) > transcription.MAX_AUDIO_BYTES:
        raise HTTPException(413, "The voice recording is too large.")
    try:
        text = await run_in_threadpool(transcription.transcribe, wav, language)
    except transcription.InvalidAudio as exc:
        raise HTTPException(422, str(exc)) from exc
    except transcription.TranscriptionUnavailable as exc:
        raise HTTPException(503, str(exc)) from exc
    return SpeechTranscript(text=text, language=language)
