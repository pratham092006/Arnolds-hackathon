# Cyber Suraksha 2.0: live demo script (citizen side)

About **6 minutes**. Two people:
- **Presenter**: drives the citizen app and talks.
- **Operator**: plays the officer and the bank in the **officer console** (a second browser window at http://localhost:3000/officer), on cue.

The terminal commands (`docs/demo/officer.sh`) are the backup if the console misbehaves.

All timings below were measured in a rehearsal on the real API with demo mode at **20 s per SLA hour**.

---

## 0. Setup (10 minutes before)

**Terminal 1: API (fresh database, so the demo case is the newest one)**
```bash
cd ~/arnolds-hackathon/api
rm -f cyber_suraksha.db
uv run python -m app.seed
uv run uvicorn app.main:app
```

**Terminal 2: web app.** Use a production build, which runs faster than `npm run dev`.

`web/.env.local` must contain:
```
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_DEMO_USER_ID=36
NEXT_PUBLIC_DEMO_ADMIN_ID=34
```
Then:
```bash
cd ~/arnolds-hackathon/web
npm run build && npm start
```

**Optional: real email when a case reaches L2.** Add these to `api/.env` before starting the API:
```
SMTP_USER=<the Gmail address that sends>
SMTP_PASSWORD=<a Google app password: Google Account > Security > App passwords>
L2_ALERT_EMAIL=<the inbox that receives L2 alerts>
```
Put the receiving inbox's Gmail app on screen or on a phone. Never type the app password into chat or commit it.

**Officer console (operator's window).** Open http://localhost:3000/officer in a **second** browser window and sign in as **SBI Fraud Desk** for now. Personas:
- SP Nashik (L2) and the bank desk are in the main list.
- Every investigating officer is under "All investigating officers".

**Terminal 3: backup helper.** Stay in the repo root and check it works:
```bash
cd ~/arnolds-hackathon
bash docs/demo/officer.sh who
```
It prints "No complaints yet" on a fresh database. That's expected.

**Browser (Chrome)**
1. Open a new **incognito** window at http://localhost:3000.
2. Press F12, then use the device toolbar (Cmd + Shift + M) and pick a phone size, e.g. "Pixel 7".
3. Scroll to the footer, tick **Demo mode** and leave the slider at **20**. Do this **before** filing: the server only speeds up clocks that start after it's switched on.
4. Keep `docs/demo/upi-receipt.png` handy for the evidence upload.
5. Copy the story text from Act 2 to your clipboard. Typing live wastes time.

---

## Act 1: Hook and home page (40 s)

**Say:** "cybercrime.gov.in is where Indians report cyber fraud. Victims face a long English-first form, no help in the first golden hour when money can still be stopped, and no way to see who is handling their case or what happens when nobody acts. We rebuilt it around the victim."

**Do:**
1. Switch the language at the top to **हिन्दी**. The whole app changes.
2. Switch back to **English**.
3. Scroll to **Scams trending this week**.
   **Say:** "Live from complaints on the platform, each with a prevention tip."
4. Scroll back up.

## Act 2: Report in under 5 minutes (90 s)

1. Tap the red **I lost money** card.
2. Paste the story. It's written in Marathi-English mix, the way people really write:
   > Mala SBI madhun call aala, KYC update karaycha mhanale. OTP dila ani UPI ne Rs 40,000 gele to kyc.update.sbi@okaxis. Caller number 9876501234

   **Say:** "Citizens can also speak instead of typing, in 7 languages." Point at the mic, but don't use it live.
3. Tap **Continue**. The AI suggests **Fraud Call / Vishing (fake KYC)**.
   **Say:** "The citizen can accept or change it."
   Tap **Looks right**.
4. Lost money? **Yes**. When? **< 1 hour ago**. The **Golden Hour** banner appears.
   **Say:** "Under an hour: this case gets compressed deadlines and an automatic bank-hold request."
5. Bank: **State Bank of India**. UTR: `433812765409`. Tap **Continue**.
6. Upload `upi-receipt.png`.
   **Say:** "The file is fingerprinted with SHA-256 for tamper-proof evidence, and the UPI ID, amount and UTR are read from the screenshot."
   Tap **Continue**.
7. The suspect UPI ID and phone number are already filled in from the story. Tap **Continue**.
8. Name `Ramesh Patil`, mobile `9822012345`, district **Nashik** (the pincode is optional). Tap **Continue**.
9. Review screen. Point at the **complaint quality score**. Tap **Submit and alert my bank**.

## Act 3: Accountability you can watch (75 s)

The tracker opens. **Start talking immediately: the clock is already running.**

1. **Say:**
   - "Acknowledgement number, Golden Hour priority."
   - "*Who* owns my case right now: the Station IO, with a live countdown."
   - "The bank hold request has already gone to SBI."
2. **~20 s after filing:** it escalates to **Station in-charge (SHO)**.
   **Say:** "Nobody acted, so the system escalated it automatically. The citizen gets an SMS, and the miss is recorded against that officer."
3. **~40 s after filing:** it escalates to **District SP Cyber**. Scroll to the timeline and the SMS updates.
   If email is set up, the L2 alert arrives in the inbox now.
   **Say:** "The District SP just got an email: Golden Hour case, ₹40,000, who missed the deadline, and a link straight to the case. No citizen data leaves the system."
4. **Operator (bank desk window):** on the hold request, click **Mark received**, then **Funds on hold**.
   Backup: `bash docs/demo/officer.sh bank-received` then `bash docs/demo/officer.sh bank-hold`.
   Within 5 s the tracker shows **Amount on hold**, in green.
   **Say:** "The money is frozen inside the golden hour."
5. **Operator:** sign out (top right), sign in as **SP Nashik**, then show the judges the console:
   - **Escalations:** the case is listed, and the officers who missed their deadlines are shown in red.
   - Open the case. It shows the citizen's account, evidence with SHA-256 and the full history.
   - Point at **Missed-deadline reports**: one per escalation, naming the officer, when they got the case, the deadline, how late it went, that they never acknowledged and which warnings they ignored. Click **Show full report**.
     **Say:** "Every miss files a permanent report against the officer. It can't be edited or deleted, and it goes straight to their senior."
   - Open **Accountability**: officers ranked by missed deadlines, Golden Hour misses first.
   - Choose **Acknowledge**, write a note, **Submit action**.

   Backup: `bash docs/demo/officer.sh ack`.
   This must happen **before ~80 s**, or the case also climbs to the State Nodal officer. The SP's acknowledgement resets the clock.

## Act 4: Scam checker (40 s)

1. Open **Scam Checker** from the menu.
2. Tap the **Job offer SMS** sample, then **Check now**. Result: **Suspicious**, with the warning signs in plain language.
3. Tap **Report suspect** next to the UPI ID, then **Check now** again. It now says "Reported 1 time on the Report Suspect registry".
   **Say:** "Every citizen report protects the next person."

## Act 5: Two-way loop and feedback (60 s)

1. Go to **Track**, tap the case.
2. **Operator (as SP Nashik, on the case page):** choose **Ask citizen for info**, note `Please share the caller's number and a screenshot of the SMS.`, **Submit action**.
   Backup: `bash docs/demo/officer.sh info`.
   An orange card appears: "The officer needs more information from you".
   **Say:** "The clock pauses while we wait for the citizen, so officers aren't penalised for that."
3. Type a short reply, e.g. `Caller number was 9876501234.` Tap **Send reply**. The card disappears and the timer resumes.
4. **Operator:** choose **Action taken** (note: `Suspect account frozen; money held by the bank.`) and submit, then **Close case** (note: `Resolved. Refund process started with your bank.`) and submit.
   Backup: `bash docs/demo/officer.sh close`.
   The tracker shows "Closed" and the rating card.
5. Tap **2 stars**, then **Send feedback**. It says "A senior officer has been asked to review how your case was handled."
   **Say:** "Bad experiences go up the chain automatically."

## Act 6: Built for every Indian (45 s)

1. Tap the accessibility icon (top right): turn on **Large text** and **High contrast**, then turn them off.
   **Say:** "Zero automated accessibility violations in English and Hindi."
2. Tap the logo to go **Home**. In DevTools, open the **Network** tab, choose **Offline**, and reload. The app still opens, and so do the Report and Scam Checker pages (filing and checking need the connection back).
   **Say:** "It installs like an app and works on weak connections. The 1930 button always works."
   Switch back to **No throttling**.
3. Tap **Dashboard** in the menu.
   **Say:** "And the public can see, state by state, how fast police respond and how often deadlines are missed. Anonymised, live from the records. Accountability is public."

**Close:** "Report in minutes, in your language. Every complaint has an owner and a deadline, and escalates automatically when nobody acts. Thank you."

---

## If something breaks

| Problem | Fix |
|---|---|
| The API crashed | Restart terminal 1. The citizen app keeps working; the data comes back on reload. |
| Escalation doesn't move | Demo mode was turned on *after* filing. File a new complaint. |
| The console says "Could not reach the API" | Check terminal 1. Restart the API if needed, then click **Refresh** on the case. |
| `officer.sh` returns HTTP 409 | The action isn't allowed in the current state (e.g. closing twice). Move on. |
| The bank commands say "No bank hold" | The case wasn't Golden Hour or no bank was picked. Skip that beat. |
| Screenshot text isn't read | No internet for the OCR engine. The file still uploads with its SHA-256. Say "OCR runs on the phone". |
| Everything is down | Restart both terminals (API first). Keep a screen recording of a rehearsal as the last resort. |

## Likely judge questions

- **"Is the login real?"** Not yet. The demo uses a seeded citizen. Production uses phone-OTP login: the API already verifies Supabase JWTs.
- **"Is the AI real?"** Yes, with an Anthropic API key. Without one, a rules-based fallback classifies, so the app never blocks a victim.
- **"Does the bank really freeze money?"** It's a simulation of the bank hold flow, clearly labelled as one in the app.
- **"Are the SMS and timeline translated?"** The interface is fully translated into 7 languages. Server-generated messages are English for now, and the app says so.
- **"Are the SLA deadlines official?"** They're our proposal, configurable per state.
