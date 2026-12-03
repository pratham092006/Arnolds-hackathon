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
        assert Path(command[command.index("-f") + 1]).is_file()
        result = Path(command[command.index("-of") + 1]).with_suffix(".txt")
        result.write_text(" मला फसवणुकीचा फोन आला. \n", encoding="utf-8")

    monkeypatch.setattr(transcription.subprocess, "run", run)
    response = client.post("/ai/transcribe/mr", headers=as_user(world["citizen"]),
                           files={"file": ("marathi.wav", sample_wav(), "audio/wav")})
    assert response.status_code == 200
    assert response.json() == {"language": "mr", "text": "मला फसवणुकीचा फोन आला."}
