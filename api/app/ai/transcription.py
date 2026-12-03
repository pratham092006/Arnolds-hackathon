"""Bounded voice dictation (all 7 app languages) using a local multilingual whisper.cpp model."""

import io
import subprocess
import wave
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore

from app.config import settings

MAX_AUDIO_BYTES = 1_050_000
_SAMPLE_RATE = 16_000
_MAX_SECONDS = 30
# Whisper language codes for the app's languages (all are in Whisper's multilingual set).
LANGUAGES = frozenset({"en", "hi", "mr", "ta", "bn", "te", "gu"})
# Marathi: Whisper drifts into Hindi or romanised text, so steer it with a Devanagari prompt
# and require Devanagari output. Never --suppress-regex with Latin letters: it also suppresses
# the end-of-text token, so Whisper loops on junk until the timeout (2-3 min on an M2).
_EXTRA_ARGS = {
    "mr": ["--suppress-nst",
           "--prompt", "मराठी, देवनागरी लिपी: बँक खाते, फसवणूक, पैसे, तक्रार, ओटीपी, व्यवहार."],
}


def _devanagari(text: str) -> bool:
    return any("\u0904" <= character <= "\u0939" for character in text)


_slots = BoundedSemaphore(1)


class InvalidAudio(ValueError):
    pass


class TranscriptionUnavailable(RuntimeError):
    pass


def transcribe(wav: bytes, language: str = "mr") -> str:
    if language not in LANGUAGES:
        raise InvalidAudio("This language is not supported for voice input.")
    try:
        with wave.open(io.BytesIO(wav), "rb") as audio:
            frames = audio.getnframes()
            if (
                audio.getnchannels() != 1
                or audio.getsampwidth() != 2
                or audio.getframerate() != _SAMPLE_RATE
                or not _SAMPLE_RATE // 2 <= frames <= _SAMPLE_RATE * _MAX_SECONDS
                or len(audio.readframes(frames)) != frames * 2
            ):
                raise InvalidAudio("Record between half a second and 30 seconds of speech.")
    except (EOFError, OSError, wave.Error) as exc:
        raise InvalidAudio("The audio must be a valid WAV recording.") from exc

    cli, model = settings.whisper_cli, settings.whisper_model
    if not cli or not model or not Path(model).is_file():
        raise TranscriptionUnavailable("Voice input is unavailable on this server.")
    if not _slots.acquire(blocking=False):
        raise TranscriptionUnavailable("Another recording is being transcribed. Try again shortly.")
    try:
        with TemporaryDirectory(prefix="suraksha-speech-") as folder:
            recording = Path(folder) / "recording.wav"
            result = Path(folder) / "transcript"
            recording.write_bytes(wav)
            try:
                subprocess.run(
                    [cli, "-m", model, "-f", str(recording), "-l", language,
                     "-t", "4", "-nt", "-otxt", "-of", str(result),
                     *_EXTRA_ARGS.get(language, [])],
                    check=True,
                    timeout=60,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                text = result.with_suffix(".txt").read_text(encoding="utf-8").strip()
            except (OSError, subprocess.SubprocessError) as exc:
                raise TranscriptionUnavailable("Transcription failed. Try again.") from exc
    finally:
        _slots.release()
    if not text or (language == "mr" and not _devanagari(text)):
        raise InvalidAudio("No speech was recognized. Please speak clearly and try again.")
    return " ".join(text.split())
