import hashlib
from unittest.mock import patch

from app.models import User
from tests.conftest import as_user
from tests.test_api import file

PNG = b"\x89PNG\r\n\x1a\nfixture"


def upload(client, user):
    from app.ocr import OCRUnavailable

    with patch("app.routers.evidence.read_evidence", side_effect=OCRUnavailable("Not installed")):
        return client.post(
            "/evidence", headers=as_user(user), files={"file": ("receipt.png", PNG, "image/png")}
        )


def test_upload_attach_download_and_tamper(client, world, tmp_path, monkeypatch):
    monkeypatch.setenv("EVIDENCE_STORAGE_DIR", str(tmp_path))
    response = upload(client, world["citizen"])
    assert response.status_code == 201, response.text
    ev = response.json()
    assert ev["sha256"] == hashlib.sha256(PNG).hexdigest()
    assert ev["ocr_warning"] == "Not installed"
    endpoint = f"/evidence/{ev['id']}/file"
    assert client.get(endpoint, headers=as_user(world["citizen"])).content == PNG
    assert client.get(endpoint, headers=as_user(world["io"])).status_code == 404
    c = file(client, world, evidence_ids=[ev["id"]])
    manifest = client.get(f"/officer/cases/{c['id']}/evidence", headers=as_user(world["io"]))
    assert manifest.status_code == 200 and len(manifest.json()) == 1
    assert client.get(endpoint, headers=as_user(world["io"])).status_code == 200
    assert client.get(endpoint, headers=as_user(world["sp_other"])).status_code == 404
    next(tmp_path.iterdir()).write_bytes(b"tampered")
    assert client.get(endpoint, headers=as_user(world["citizen"])).status_code == 409


def test_evidence_cannot_be_stolen_or_reused(client, world, db, tmp_path, monkeypatch):
    monkeypatch.setenv("EVIDENCE_STORAGE_DIR", str(tmp_path))
    ev = upload(client, world["citizen"]).json()
    other = User(role="citizen", name="Another citizen")
    db.add(other)
    db.commit()
    response = client.post(
        "/complaints",
        headers=as_user(other),
        json={"narrative": "A fake KYC call happened", "evidence_ids": [ev["id"]]},
    )
    assert response.status_code == 404
    assert client.get(f"/evidence/{ev['id']}/file", headers=as_user(other)).status_code == 404
    file(client, world, evidence_ids=[ev["id"]])
    response = client.post(
        "/complaints",
        headers=as_user(world["citizen"]),
        json={"narrative": "A fake KYC call happened", "evidence_ids": [ev["id"]]},
    )
    assert response.status_code == 404


def test_evidence_mime_size_and_role_rejected(client, world):
    assert (
        client.post(
            "/evidence",
            headers=as_user(world["citizen"]),
            files={"file": ("fake.png", b"not an image", "image/png")},
        ).status_code
        == 415
    )
    assert (
        client.post(
            "/evidence",
            headers=as_user(world["citizen"]),
            files={"file": ("big.png", PNG + b"x" * (10 * 1024 * 1024))},
        ).status_code
        == 413
    )
    assert upload(client, world["io"]).status_code == 403


def test_bank_hold_lifecycle_and_callback(client, world, db):
    bank = User(role="bank", name="SBI Fraud Desk")
    db.add(bank)
    db.commit()
    c = file(client, world, entities=[{"type": "txn_id", "value": "431298765012"}])
    path = f"/complaints/{c['id']}/bank-hold"
    response = client.post(path, headers=as_user(world["citizen"]), json={"victim_bank": "SBI"})
    assert response.status_code == 201, response.text
    hold = response.json()
    assert hold["amount"] == 40000 and hold["utr"] == "431298765012"
    assert (
        client.post(path, headers=as_user(world["citizen"]), json={"victim_bank": "SBI"}).json()[
            "id"
        ]
        == hold["id"]
    )
    assert client.get("/bank/requests", headers=as_user(world["citizen"])).status_code == 403
    assert len(client.get("/bank/requests", headers=as_user(bank)).json()) == 1
    update = f"/bank/requests/{hold['id']}/status"
    for status in ("received", "on_hold"):
        assert (
            client.post(
                update,
                headers=as_user(bank),
                json={"status": status, "note": "Simulated bank update"},
            ).status_code
            == 200
        )
    assert (
        client.post(
            update, headers=as_user(bank), json={"status": "received", "note": "Cannot go back"}
        ).status_code
        == 409
    )
    tracker = client.get(f"/complaints/{c['id']}", headers=as_user(world["citizen"])).json()
    assert tracker["bank_hold"]["status"] == "on_hold"
    assert tracker["status"] == c["status"]
    assert (
        client.post(
            f"/complaints/{c['id']}/callback", headers=as_user(world["citizen"]), json={}
        ).json()["simulated"]
        is True
    )
