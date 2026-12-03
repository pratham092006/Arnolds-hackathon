"""NCRP-style crime categories, with keyword rules for the offline fallback classifier."""

# category -> subcategory -> keywords (lowercase; English plus common Hinglish/Marathi words)
TAXONOMY: dict[str, dict[str, list[str]]] = {
    "online_financial_fraud": {
        "fake_kyc_fraud": ["kyc", "pan update", "account will be blocked", "aadhaar update"],
        "upi_fraud": ["upi", "gpay", "google pay", "phonepe", "paytm", "collect request",
                      "qr code", "scan", "bhim"],
        "debit_credit_card_fraud": ["credit card", "debit card", "card blocked", "cvv",
                                    "card number"],
        "internet_banking_fraud": ["net banking", "internet banking", "netbanking"],
        "digital_arrest": ["digital arrest", "cbi", "customs", "narcotics", "parcel",
                           "video call police", "arrest warrant", "money laundering"],
        "investment_trading_scam": ["investment", "trading", "stock tips", "crypto",
                                    "double your money", "returns", "ipo"],
        "job_scam": ["job", "work from home", "part time", "task", "like youtube",
                     "rate hotels", "naukri", "registration fee"],
        "loan_app_fraud": ["loan app", "instant loan", "loan", "recovery agent"],
        "e_commerce_fraud": ["olx", "online shopping", "delivery", "refund", "order",
                             "army officer selling"],
        "customer_care_fraud": ["customer care", "helpline number", "anydesk", "teamviewer",
                                "screen share", "remote app"],
        "lottery_gift_scam": ["lottery", "kbc", "prize", "gift", "lucky draw"],
        "sim_swap_otp_fraud": ["otp", "sim swap", "sim card", "esim"],
    },
    "social_media_crime": {
        "fake_profile_impersonation": ["fake profile", "fake account", "impersonat",
                                       "using my photo"],
        "account_hacked": ["hacked", "account hack", "lost access", "whatsapp hacked",
                           "instagram hacked"],
        "cyber_bullying_stalking": ["bully", "stalk", "harass", "threat", "abuse"],
    },
    "women_child_related_crime": {
        "sextortion": ["sextortion", "nude", "video call recorded", "intimate", "blackmail"],
        "morphed_images": ["morphed", "obscene photo", "edited photo"],
    },
    "hacking_and_malware": {
        "ransomware": ["ransomware", "files encrypted", "ransom"],
        "email_compromise": ["email hacked", "phishing email", "business email"],
        "malware_apk": ["apk", "malicious app", "virus", "malware"],
        "data_breach": ["data leak", "data breach", "leaked"],
    },
    "other_cyber_crime": {"other": []},
}

CATEGORIES = list(TAXONOMY)
SUBCATEGORIES = [s for subs in TAXONOMY.values() for s in subs]
SUB_TO_CATEGORY = {s: c for c, subs in TAXONOMY.items() for s in subs}

LABELS = {
    "online_financial_fraud": "Online financial fraud",
    "social_media_crime": "Social media related crime",
    "women_child_related_crime": "Women / child related crime",
    "hacking_and_malware": "Hacking / malware",
    "other_cyber_crime": "Other cyber crime",
    "fake_kyc_fraud": "Fake KYC fraud",
    "upi_fraud": "UPI fraud",
    "debit_credit_card_fraud": "Debit / credit card fraud",
    "internet_banking_fraud": "Internet banking fraud",
    "digital_arrest": "Digital arrest scam",
    "investment_trading_scam": "Investment / trading scam",
    "job_scam": "Job / task scam",
    "loan_app_fraud": "Loan app fraud",
    "e_commerce_fraud": "E-commerce fraud",
    "customer_care_fraud": "Fake customer care fraud",
    "lottery_gift_scam": "Lottery / gift scam",
    "sim_swap_otp_fraud": "SIM swap / OTP fraud",
    "fake_profile_impersonation": "Fake profile / impersonation",
    "account_hacked": "Account hacked",
    "cyber_bullying_stalking": "Cyber bullying / stalking",
    "sextortion": "Sextortion",
    "morphed_images": "Morphed images",
    "ransomware": "Ransomware",
    "email_compromise": "Email compromise",
    "malware_apk": "Malicious app / malware",
    "data_breach": "Data breach",
    "other": "Other",
}
