import io
import wave
from pathlib import Path

from app.ai import transcription
from app.config import settings
from tests.conftest import as_user


def sample_wav():
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as audio:
        audio.setparams((1, 2, 16_000, 0, "NONE", "not compressed"))
        audio.writeframes(bytes(32_000))
    return buffer.getvalue()


def test_voice_requires_auth(client, world):
    files = {"file": ("marathi.wav", sample_wav(), "audio/wav")}
    assert client.post("/ai/transcribe/mr", files=files).status_code == 401
    invalid = client.post("/ai/transcribe/mr", headers=as_user(world["citizen"]),
                          files={"file": ("marathi.wav", b"no wav", "audio/wav")})
    assert invalid.status_code == 422


def test_marathi_voice_uses_explicit_locale_and_returns_unicode(client, world, monkeypatch, tmp_path):
    model = tmp_path / "test-model.bin"
    model.touch()
    monkeypatch.setattr(settings, "whisper_cli", "whisper-cli")
    monkeypatch.setattr(settings, "whisper_model", str(model))

    def run(command, **kwargs):
        assert command[command.index("-l") + 1] == "mr"
        assert "--prompt" in command
        assert "--suppress-regex" not in command  # it blocks end-of-text: Whisper never stops
        assert Path(command[command.index("-f") + 1]).is_file()
        result = Path(command[command.index("-of") + 1]).with_suffix(".txt")
        result.write_text(" मला फसवणुकीचा फोन आला. \n", encoding="utf-8")

    monkeypatch.setattr(transcription.subprocess, "run", run)
    response = client.post("/ai/transcribe/mr", headers=as_user(world["citizen"]),
                           files={"file": ("marathi.wav", sample_wav(), "audio/wav")})
    assert response.status_code == 200
    assert response.json() == {"language": "mr", "text": "मला फसवणुकीचा फोन आला."}


def test_every_app_language_is_transcribed_with_its_own_whisper_code(client, world, monkeypatch,
                                                                       tmp_path):
    """The iPhone app has no browser speech recognition, so Hindi etc. go through Whisper too."""
    model = tmp_path / "test-model.bin"
    model.touch()
    monkeypatch.setattr(settings, "whisper_cli", "whisper-cli")
    monkeypatch.setattr(settings, "whisper_model", str(model))
    seen = []

    def run(command, **kwargs):
        seen.append(command[command.index("-l") + 1])
        assert "--prompt" not in command  # the Marathi hint is for Marathi only
        Path(command[command.index("-of") + 1]).with_suffix(".txt").write_text(
            "मुझे धोखाधड़ी का फोन आया", encoding="utf-8")

    monkeypatch.setattr(transcription.subprocess, "run", run)
    response = client.post("/ai/transcribe/hi", headers=as_user(world["citizen"]),
                           files={"file": ("hindi.wav", sample_wav(), "audio/wav")})
    assert response.status_code == 200
    assert response.json() == {"language": "hi", "text": "मुझे धोखाधड़ी का फोन आया"}
    assert seen == ["hi"]

    # A language the app doesn't offer is rejected before Whisper runs.
    other = client.post("/ai/transcribe/fr", headers=as_user(world["citizen"]),
                        files={"file": ("fr.wav", sample_wav(), "audio/wav")})
    assert other.status_code == 422 and seen == ["hi"]


def test_voice_without_whisper_installed_says_so(client, world, monkeypatch):
    monkeypatch.setattr(settings, "whisper_cli", None)
    response = client.post("/ai/transcribe/en", headers=as_user(world["citizen"]),
                           files={"file": ("en.wav", sample_wav(), "audio/wav")})
    assert response.status_code == 503
    assert response.json()["detail"] == "Voice input is unavailable on this server."


def test_marathi_rejects_output_without_devanagari(client, world, monkeypatch, tmp_path):
    model = tmp_path / "test-model.bin"
    model.touch()
    monkeypatch.setattr(settings, "whisper_cli", "whisper-cli")
    monkeypatch.setattr(settings, "whisper_model", str(model))
    monkeypatch.setattr(transcription.subprocess, "run", lambda command, **kw: Path(
        command[command.index("-of") + 1]).with_suffix(".txt").write_text("[music]", "utf-8"))
    response = client.post("/ai/transcribe/mr", headers=as_user(world["citizen"]),
                           files={"file": ("marathi.wav", sample_wav(), "audio/wav")})
    assert response.status_code == 422
