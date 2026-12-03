"""Bounded Marathi dictation using a locally installed multilingual whisper.cpp model."""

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
_slots = BoundedSemaphore(1)


class InvalidAudio(ValueError):
    pass


class TranscriptionUnavailable(RuntimeError):
    pass


def transcribe_marathi(wav: bytes) -> str:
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
        raise TranscriptionUnavailable("Marathi dictation is unavailable on this server.")
    if not _slots.acquire(blocking=False):
        raise TranscriptionUnavailable("Another recording is being transcribed. Try again shortly.")
    try:
        with TemporaryDirectory(prefix="suraksha-speech-") as folder:
            recording = Path(folder) / "recording.wav"
            result = Path(folder) / "transcript"
            recording.write_bytes(wav)
            try:
                subprocess.run(
                    [cli, "-m", model, "-f", str(recording), "-l", "mr",
                     "-t", "4", "-nt", "-otxt", "-of", str(result)],
                    check=True,
                    timeout=35,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                text = result.with_suffix(".txt").read_text(encoding="utf-8").strip()
            except (OSError, subprocess.SubprocessError) as exc:
                raise TranscriptionUnavailable("Marathi transcription failed. Try again.") from exc
    finally:
        _slots.release()
    if not text:
        raise InvalidAudio("No speech was recognized. Please speak clearly and try again.")
    return " ".join(text.split())
