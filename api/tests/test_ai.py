"""AI layer without a network: regex extraction and the rule-based classifier fallback."""

from app.ai import classifier, extractor

UPI_SCREENSHOT = """Paid to SBI KYC Help
kycupdate.help@ybl
₹40,000.00
UPI Ref No: 431298765012
From: ramesh.nashik@oksbi
Call 98765 43210 for help. Visit http://sbi-kyc-update.in/verify
Email support@sbi-help.com"""


def test_extract_entities_from_upi_receipt():
    ents = extractor.extract_entities(UPI_SCREENSHOT)
    assert ("upi", "kycupdate.help@ybl") in ents
    assert ("txn_id", "431298765012") in ents
    assert ("phone", "9876543210") in ents
    assert ("url", "sbi-kyc-update.in/verify") in ents
    assert ("email", "support@sbi-help.com") in ents
    # An email is not a UPI ID, and the UTR is not a phone number.
    assert ("upi", "support@sbi-help.com") not in ents
    assert not any(t == "phone" and v in "431298765012" for t, v in ents)


def test_extract_amounts():
    assert 40000.0 in extractor.extract_amounts(UPI_SCREENSHOT)
    assert extractor.extract_amounts("lost 15,500 rupees") == [15500.0]


def test_extract_without_llm_falls_back_to_rules():
    out = extractor.extract(UPI_SCREENSHOT)  # no API key in tests
    assert out["source"] == "rules" and out["fields"] is None
    assert {"type": "upi", "value": "kycupdate.help@ybl"} in out["entities"]


def test_phone_normalisation():
    assert extractor.normalise("phone", "+91-98765 43210") == "9876543210"


def test_rules_classifier():
    r = classifier.classify("Someone called saying my KYC is pending and account will be "
                            "blocked. I paid Rs 40,000 on PhonePe.")
    assert r["source"] == "rules"
    assert r["subcategory"] == "fake_kyc_fraud"
    assert r["category"] == "online_financial_fraud"
    assert r["amount_lost"] == 40000.0
    assert 0 < r["confidence"] <= 0.85

    r = classifier.classify("They said CBI digital arrest, money laundering, video call police")
    assert r["subcategory"] == "digital_arrest"

    # The lure beats the payment channel.
    r = classifier.classify("Bank KYC update call, I sent money on UPI via PhonePe and GPay")
    assert r["subcategory"] == "fake_kyc_fraud"
    r = classifier.classify("Someone used my UPI to send money without my knowledge")
    assert r["subcategory"] == "upi_fraud"

    r = classifier.classify("something strange happened to me yesterday")
    assert r["subcategory"] == "other" and r["confidence"] == 0.2
