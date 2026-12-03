"""Walk the 5-minute demo script against a running, seeded API and report each step.

    uv run python -m scripts.smoke [BASE_URL]      (default http://localhost:8000)

Needs RATE_LIMIT_ENABLED=false on the server. Leaves demo mode OFF when it finishes.
Persona ids are the seed's: Ramesh 36, Priya 37, SHO Nashik 13, SP Nashik 25,
I4C admin 34, SBI Fraud Desk 35.
"""

import sys
import time

import httpx

RAMESH, PRIYA, SHO, SP, I4C, BANK = 36, 37, 13, 25, 34, 35
STORY = ("मला KYC अपडेट करण्यासाठी बँकेतून फोन आला. मी PhonePe वरून kycupdate.help@ybl ला "
         "Rs 40,000 पाठवले. UPI Ref No: 431298765012")


def as_(uid: int) -> dict:
    return {"X-Demo-User": str(uid)}


def step(name: str, ok: bool, detail: str = "") -> bool:
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""))
    return ok


def main(base: str) -> int:
    c = httpx.Client(base_url=base, timeout=60)
    results = []

    # 2. Filing: Marathi story, AI fills category, amount, UTR, suspect UPI ID
    ai = c.post("/ai/classify", headers=as_(RAMESH), json={"text": STORY}).json()
    results.append(step("classify Marathi story", ai.get("category") == "online_financial_fraud",
                        f"{ai.get('subcategory')} {ai.get('confidence')} via {ai.get('source')}"))
    r = c.post("/complaints", headers=as_(RAMESH), json={"narrative": STORY, "language": "mr",
                                                         "amount_lost": 40000})
    comp = r.json()
    results.append(step("file complaint", r.status_code == 201, comp.get("ack_no", r.text[:120])))
    if r.status_code != 201:
        return 1
    cid = comp["id"]
    ents = {(e["type"], e["value"]) for e in comp["entities"]}
    results.append(step("suspect UPI + UTR extracted",
                        ("upi", "kycupdate.help@ybl") in ents and ("txn_id", "431298765012") in ents))

    # 3. Golden Hour: banner, hold request, bank console marks it on hold
    results.append(step("golden hour", comp["golden_hour"]))
    c.post(f"/complaints/{cid}/bank-hold", headers=as_(RAMESH), json={"victim_bank": "SBI"})
    hold = next(h for h in c.get("/bank/requests", headers=as_(BANK)).json()
                if h["complaint_id"] == cid)
    for st in ("received", "on_hold"):
        c.post(f"/bank/requests/{hold['id']}/status", headers=as_(BANK),
               json={"status": st, "note": "Amount frozen at beneficiary bank"})
    t = c.get(f"/complaints/{cid}", headers=as_(RAMESH)).json()
    results.append(step("bank hold on_hold in tracker",
                        (t.get("bank_hold") or {}).get("status") == "on_hold"))

    # 4. Escalation: demo mode, officer does nothing, case climbs L0 -> L2
    c.put("/admin/demo-mode", headers=as_(I4C), json={"enabled": True, "seconds_per_hour": 2})
    try:
        r = c.post("/complaints", headers=as_(RAMESH), json={
            "narrative": "Fake KYC call, paid Rs 15,000 to refund.desk@ybl", "amount_lost": 15000,
            "language": "en"})
        eid = r.json()["id"]
        level = 0
        deadline = time.time() + 30  # golden-hour SLAs at 2 s/hour: L0 1 s, L1 2 s
        while level < 2 and time.time() < deadline:
            time.sleep(1)
            c.post("/admin/escalation/scan", headers=as_(I4C))
            level = c.get(f"/complaints/{eid}", headers=as_(RAMESH)).json()["level"]
        results.append(step("case climbs to L2 (District SP)", level >= 2, f"level {level}"))
        inbox = c.get("/notifications", headers=as_(RAMESH)).json()
        results.append(step("citizen SMS about escalation",
                            any("escalated" in n["message"] for n in inbox)))
        queue = c.get("/supervisor/escalations", headers=as_(SP)).json()
        results.append(step("SP escalation queue shows it", any(q["id"] == eid for q in queue)))
    finally:
        c.put("/admin/demo-mode", headers=as_(I4C), json={"enabled": False})

    # 5. Scam checker: Priya's job-offer SMS
    sms = ("Congratulations! Part time job, earn Rs 5000 daily. Pay registration fee Rs 499 to "
           "hr.jobs.pay@axl to start today.")
    chk = c.post("/checker/check", headers=as_(PRIYA), json={"text": sms}).json()
    results.append(step("Priya's SMS = reported scam", chk.get("verdict") == "reported_scam",
                        "; ".join(chk.get("reasons", [])[:1])))

    # 6. Close: public dashboard
    stats = c.get("/public/stats").json()
    results.append(step("public dashboard", bool(stats) and "state" in stats[0]))

    print(f"\n{sum(results)}/{len(results)} steps passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"))
