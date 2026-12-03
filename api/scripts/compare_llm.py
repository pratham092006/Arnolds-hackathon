"""Run the classifier and scam-check prompts on Hindi, Marathi and English samples, once per
AI backend, and print what each one answers. Calls the backends directly, skipping the cache.

    uv run python -m scripts.compare_llm             (backends from api/.env)

Set LOCAL_LLM_URL (and ANTHROPIC_API_KEY to compare with Claude) in api/.env first.
"""

import time

from app.ai import classifier, language, llm, scam_check
from app.config import settings

# (language, text, expected subcategory)
COMPLAINTS = [
    ("en", ("Got a call that my SBI KYC is pending and the account will be blocked today. "
           "I shared the OTP and Rs 40,000 was debited."), "fake_kyc_fraud"),
    ("hi", ("मुझे CBI अफसर बनकर वीडियो कॉल आया, बोले मेरे नाम पर ड्रग्स का पार्सल पकड़ा गया है। "
           "दो दिन कॉल पर रखा और 2 लाख रुपये ट्रांसफर करवाए।"), "digital_arrest"),
    ("hi", ("Telegram pe part time job mila, YouTube videos like karne ke paise. Pehle 200 mile, "
           "phir task ke naam pe 35,000 jama karwa liye."), "job_scam"),
    ("mr", ("मला KYC अपडेट करण्यासाठी बँकेतून फोन आला. मी PhonePe वरून kycupdate.help@ybl ला "
           "Rs 40,000 पाठवले."), "fake_kyc_fraud"),
    ("mr", ("शेअर मार्केट टिप्स च्या WhatsApp ग्रुप मध्ये 300% परतावा सांगितला. मी अॅप मध्ये "
           "1.5 लाख गुंतवले, आता पैसे काढता येत नाहीत."), "investment_trading_scam"),
]

MESSAGES = [
    ("en", ("Dear customer your electricity will be disconnected tonight at 9:30 PM. Call "
           "officer 9876543210 immediately.")),
    ("hi", "आपका KBC लॉटरी में 25 लाख का इनाम निकला है। प्रोसेसिंग फीस 5000 रुपये भेजें।"),
    ("mr", "उद्या संध्याकाळी 6 वाजता सोसायटीची मीटिंग आहे, सर्वांनी यावे."),
]


def backends() -> list:
    out = []
    if settings.anthropic_api_key:
        out.append(("claude", llm._claude))
    if settings.local_llm_url:
        out.append((settings.local_llm_model, llm._local))
    return out


def run(backend, system, text, schema):
    start = time.monotonic()
    try:
        result = backend(system, text, schema, 2048)
    except llm.LLMUnavailable as e:
        result = {"error": str(e)}
    return result, time.monotonic() - start


def main() -> None:
    names = backends()
    if not names:
        raise SystemExit("Set LOCAL_LLM_URL and/or ANTHROPIC_API_KEY in api/.env")

    hits = {name: 0 for name, _ in names}
    print("== Complaint classifier ==")
    for lang, text, expected in COMPLAINTS:
        print(f"\n[{lang}] {text[:70]}...  expected: {expected}")
        for name, backend in names:
            system = (f"{classifier.CLASSIFY_SYSTEM}\n- Write missing_info in "
                      f"{language.reply_instruction(text)}.")
            r, secs = run(backend, system,
                          f"<complaint>\n{text}\n</complaint>", classifier.CLASSIFY_SCHEMA)
            if "error" in r:
                print(f"  {name:12} ERROR {r['error']}")
                continue
            ok = r["subcategory"] == expected
            hits[name] += ok
            print(f"  {name:12} {'OK ' if ok else 'XX '}{r['subcategory']:24} "
                  f"conf={r['confidence']:.2f} lang={language.detect(text)[0]} "
                  f"amount={r['amount_lost']} {secs:.1f}s")
            print(f"  {'':12} missing_info: {r['missing_info']}")

    print("\n== Scam checker ==")
    for lang, text in MESSAGES:
        print(f"\n[{lang}] {text[:70]}...")
        for name, backend in names:
            system = (f"{scam_check.SCAM_CHECK_SYSTEM}\n- Write the explanation in "
                      f"{language.reply_instruction(text)}.")
            r, secs = run(backend, system,
                          f"<message>\n{text}\n</message>", scam_check.SCAM_CHECK_SCHEMA)
            print(f"  {name:12} {r.get('risk', 'ERROR'):6} {secs:.1f}s  "
                  f"{r.get('explanation') or r.get('error')}")

    print("\n== Classifier accuracy ==")
    for name, n in hits.items():
        print(f"  {name:12} {n}/{len(COMPLAINTS)}")


if __name__ == "__main__":
    main()
