import hashlib
import shutil
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from app.ocr import MAX_BYTES, OCRError, OCRUnavailable, read_evidence

PNG = b"\x89PNG\r\n\x1a\nsynthetic fixture"


def test_hashes_original_bytes_and_cleans_temporary_file():
    paths = []

    def run(command, **kwargs):
        paths.append(Path(command[1]))
        assert paths[0].read_bytes() == PNG
        assert kwargs["timeout"] == 20
        assert command[-1] == "eng+mar"
        return subprocess.CompletedProcess(command, 0, b"UTR: 123456789012\n", b"")

    with (
        patch("app.ocr.shutil.which", return_value="/usr/bin/tesseract"),
        patch("app.ocr.subprocess.run", side_effect=run),
    ):
        result = read_evidence(PNG, language="eng+mar")
    assert result.text == "UTR: 123456789012"
    assert result.sha256 == hashlib.sha256(PNG).hexdigest()
    assert result.size_bytes == len(PNG)
    assert result.uploaded_at.tzinfo is None
    assert not paths[0].exists()


@pytest.mark.parametrize(
    "data,language",
    [
        (b"", "eng"),
        (b"not an image", "eng"),
        (PNG, "--help"),
        (PNG + b"x" * MAX_BYTES, "eng"),
    ],
)
def test_rejects_invalid_input_before_running_command(data, language):
    with patch("app.ocr.subprocess.run") as run:
        with pytest.raises(OCRError):
            read_evidence(data, language=language)
        run.assert_not_called()


def test_missing_optional_executable():
    with patch("app.ocr.shutil.which", return_value=None), pytest.raises(OCRUnavailable):
        read_evidence(PNG)


@pytest.mark.parametrize(
    "outcome",
    [
        subprocess.TimeoutExpired("tesseract", 20),
        subprocess.CompletedProcess([], 1, b"", b"decoder failed"),
        subprocess.CompletedProcess([], 0, b"  \n", b""),
    ],
)
def test_ocr_failures_are_explicit(outcome):
    kwargs = (
        {"side_effect": outcome} if isinstance(outcome, Exception) else {"return_value": outcome}
    )
    with (
        patch("app.ocr.shutil.which", return_value="tesseract"),
        patch("app.ocr.subprocess.run", **kwargs),
        pytest.raises(OCRError),
    ):
        read_evidence(PNG)


def test_pdf_uses_bounded_text_extraction():
    with (
        patch("app.ocr.shutil.which", return_value="pdftotext"),
        patch(
            "app.ocr.subprocess.run",
            return_value=subprocess.CompletedProcess([], 0, b"Bank statement", b""),
        ) as run,
    ):
        result = read_evidence(b"%PDF-1.7 synthetic")
    assert result.engine == "pdftotext"
    assert run.call_args.args[0][1:5] == ["-f", "1", "-l", "20"]


@pytest.mark.skipif(
    not shutil.which("convert") or not shutil.which("tesseract"),
    reason="Optional OCR and fixture renderer are not installed",
)
def test_real_png_ocr_extracts_transaction_id():
    from app.ai.extractor import extract

    png = subprocess.run(
        [
            "convert",
            "-background",
            "white",
            "-fill",
            "black",
            "-font",
            "DejaVu-Sans",
            "-pointsize",
            "32",
            "label:UPI Ref No: 431298765012",
            "png:-",
        ],
        capture_output=True,
        check=True,
        timeout=10,
    ).stdout
    result = read_evidence(png)
    assert {"type": "txn_id", "value": "431298765012"} in extract(result.text, use_llm=False)[
        "entities"
    ]
