"""End-to-end through HTTP: Ramesh files, SI Patil acts, the SP sees escalations, Priya checks."""

from app.models import Complaint, Suspect
from tests.conftest import as_user


def file(client, world, **extra):
    body = {"narrative": "Fake KYC call. I paid Rs 40,000 to kycupdate.help@ybl on PhonePe.",
            "language": "mr", **extra}
    r = client.post("/complaints", json=body, headers=as_user(world["citizen"]))
    assert r.status_code == 201, r.text
    return r.json()


def test_auth_required(client):
    assert client.get("/me").status_code == 401


def test_citizen_files_and_tracks(client, world):
    c = file(client, world)
    assert c["subcategory"] == "fake_kyc_fraud"
    assert c["amount_lost"] == 40000
    assert c["golden_hour"] is True  # money lost, time unknown -> urgent
    assert c["status"] == "assigned"
    assert c["owner_label"].startswith("Cyber Cell, Nashik")
    assert [s["done"] for s in c["timeline"]] == [True, True, False, False, False]
    assert {"type": "upi", "value": "kycupdate.help@ybl"} in c["entities"]
    assert c["sla"]["seconds_left"] > 0

    r = client.get(f"/complaints/{c['id']}", headers=as_user(world["citizen"]))
    assert r.status_code == 200
    inbox = client.get("/notifications", headers=as_user(world["citizen"])).json()
    assert any(c["ack_no"] in n["message"] for n in inbox)


def test_citizen_cannot_see_others_or_officer_endpoints(client, world):
    c = file(client, world)
    assert client.get(f"/complaints/{c['id']}", headers=as_user(world["io"])).status_code == 403
    assert client.get("/officer/queue", headers=as_user(world["citizen"])).status_code == 403


def test_officer_queue_view_and_action(client, world):
    c = file(client, world)
    io = as_user(world["io"])
    q = client.get("/officer/queue", headers=io).json()
    assert q[0]["ack_no"] == c["ack_no"] and q[0]["golden_hour"]
    assert q[0]["citizen_phone_masked"] == "98XXXXXX10"

    case = client.get(f"/officer/cases/{c['id']}", headers=io).json()
    assert case["narrative"].startswith("Fake KYC")

    r = client.post(f"/officer/cases/{c['id']}/actions", headers=io,
                    json={"action_code": "bank_contacted", "note": "Sent hold request to SBI"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "under_investigation"

    r = client.post(f"/officer/cases/{c['id']}/actions", headers=io,
                    json={"action_code": "close", "note": "x"})
    assert r.status_code == 422  # note too short

    # Another district's SP cannot open it.
    other = as_user(world["sp_other"])
    assert client.get(f"/officer/cases/{c['id']}", headers=other).status_code == 404


def test_supervisor_escalation_queue_after_demo_scan(client, world):
    c = file(client, world)
    i4c = as_user(world["i4c"])
    assert client.put("/admin/demo-mode", headers=i4c,
                      json={"enabled": True, "seconds_per_hour": 0.001}).status_code == 200
    try:
        c = file(client, world)  # SLA started under demo mode: due almost immediately
        import time

        time.sleep(0.05)
        scan = client.post("/admin/escalation/scan", headers=i4c).json()
        assert c["id"] in scan["escalated"]
        queue = client.get("/supervisor/escalations", headers=as_user(world["sho"])).json()
        item = next(i for i in queue if i["id"] == c["id"])
        assert item["level"] == 1 and item["breached_by"] == ["SI Kale"]
        tracker = client.get(f"/complaints/{c['id']}", headers=as_user(world["citizen"])).json()
        assert tracker["escalation_history"][-1]["action_code"] == "escalated"
        assert tracker["can_request_escalation"] is True
    finally:
        client.put("/admin/demo-mode", headers=i4c, json={"enabled": False})


def test_fast_forward_escalates_without_waiting(client, world):
    c = file(client, world)  # normal mode: 30-minute golden-hour clock
    i4c = as_user(world["i4c"])
    r = client.post("/admin/escalation/fast-forward", headers=i4c, json={"ack_no": c["ack_no"]})
    assert r.status_code == 200, r.text
    assert r.json()["from_level"] == 0 and r.json()["level"] == 1
    queue = client.get("/supervisor/escalations", headers=as_user(world["sho"])).json()
    assert any(i["id"] == c["id"] for i in queue)
    tracker = client.get(f"/complaints/{c['id']}", headers=as_user(world["citizen"])).json()
    assert "fast-forwarded" in tracker["escalation_history"][-1]["note"]
    # Climb to the top of the ladder, then it refuses.
    for _ in range(3):
        assert client.post("/admin/escalation/fast-forward", headers=i4c,
                           json={"ack_no": c["ack_no"]}).status_code == 200
    r = client.post("/admin/escalation/fast-forward", headers=i4c, json={"ack_no": c["ack_no"]})
    assert r.status_code == 409


def test_fast_forward_requires_i4c_and_known_case(client, world):
    c = file(client, world)
    body = {"ack_no": c["ack_no"]}
    sp = as_user(world["sp"])
    assert client.post("/admin/escalation/fast-forward", headers=sp, json=body).status_code == 403
    i4c = as_user(world["i4c"])
    assert client.post("/admin/escalation/fast-forward", headers=i4c,
                       json={"ack_no": "NOPE"}).status_code == 404


def test_demo_mode_speeds_up_clocks_already_running(client, world, db):
    c = file(client, world)  # filed before demo mode: real deadline
    i4c = as_user(world["i4c"])
    try:
        client.put("/admin/demo-mode", headers=i4c, json={"enabled": True, "seconds_per_hour": 1})
        db.expire_all()
        row = db.get(Complaint, c["id"])
        assert (row.sla_due_at - row.sla_started_at).total_seconds() < 5
    finally:
        client.put("/admin/demo-mode", headers=i4c, json={"enabled": False})


def test_admin_requires_i4c(client, world):
    assert client.get("/admin/demo-mode", headers=as_user(world["sp"])).status_code == 403


def test_scam_checker(client, world, db):
    db.add(Suspect(type="upi", value="hr.jobs.pay@axl", report_count=14))
    db.commit()
    sms = ("Congrats! Part time job, earn 5000 daily. Pay registration fee Rs 499 to "
           "hr.jobs.pay@axl. Urgent, offer closes in 2 hours.")
    r = client.post("/checker/check", json={"text": sms}).json()
    assert r["verdict"] == "reported_scam"
    assert any("Reported 14 times" in x for x in r["reasons"])

    r = client.post("/checker/check", json={"text": "Your KYC is pending, account will be "
                                                    "blocked. Click bit.ly/xyz"}).json()
    assert r["verdict"] == "suspicious"

    r = client.post("/checker/check", json={"text": "See you at 5 for tea"}).json()
    assert r["verdict"] == "safe"


def test_checker_matches_identifiers_from_complaints(client, world):
    file(client, world)
    r = client.post("/checker/check", json={"text": "pay kycupdate.help@ybl now"}).json()
    assert r["verdict"] == "reported_scam"
    assert r["identifiers"][0]["complaint_count"] == 1


def test_area_queue_shows_every_case_in_the_officers_jurisdiction(client, world):
    c = file(client, world)
    io_owns = any(r["ack_no"] == c["ack_no"]
                  for r in client.get("/officer/queue", headers=as_user(world["io"])).json())
    other_io = world["io2"] if io_owns else world["io"]

    def area(who):
        return client.get("/officer/queue?scope=area", headers=as_user(world[who])).json()

    # A fellow IO at the same station sees it, marked as someone else's, phone still masked.
    other_key = "io2" if other_io is world["io2"] else "io"
    (row,) = area(other_key)
    assert row["ack_no"] == c["ack_no"] and row["mine"] is False
    assert row["owner_name"] in ("SI Patil", "SI Kale") and row["citizen_phone_masked"] == "98XXXXXX10"
    assert client.get("/officer/queue", headers=as_user(other_io)).json() == []  # default: own only

    # Up the chain: SHO, district SP, state nodal and I4C all see it; another district does not.
    for who in ("sho", "sp", "state", "i4c"):
        assert [r["ack_no"] for r in area(who)] == [c["ack_no"]], who
    assert area("sp_other") == []

    # Seeing is not acting: the other IO can read the case but not act on it.
    assert client.get(f"/officer/cases/{c['id']}", headers=as_user(other_io)).status_code == 200
    r = client.post(f"/officer/cases/{c['id']}/actions", headers=as_user(other_io),
                    json={"action_code": "acknowledge", "note": "Looking into this"})
    assert r.status_code == 403
    assert client.get("/officer/queue?scope=everything", headers=as_user(other_io)).status_code == 422
