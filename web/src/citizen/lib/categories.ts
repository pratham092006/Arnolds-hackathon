// NCRP-style categories and subcategories used by the classifier and the
// override dropdown.

export const CATEGORIES: Record<string, string[]> = {
  "Online Financial Fraud": [
    "UPI Related Frauds",
    "Fraud Call / Vishing (fake KYC, fake bank call)",
    "Debit / Credit Card Fraud",
    "Internet Banking Related Fraud",
    "E-Wallet Related Fraud",
    "Customer Care Fraud",
    "Investment / Trading Scam",
    "Online Job Fraud",
    "Loan App Fraud",
    "Digital Arrest Scam",
    "E-commerce / Online Shopping Fraud",
    "Lottery / Gift Scam",
    "SIM Swap / OTP Fraud",
  ],
  "Women / Child Related Crime": [
    "Sextortion",
    "Sexually Explicit Content",
    "Cyber Stalking / Harassment",
  ],
  "Social Media Related Crime": [
    "Fake / Impersonating Profile",
    "Cyber Bullying",
    "Account Hacked",
  ],
  "Hacking / Data Breach": [
    "Email Hacking",
    "Ransomware",
    "Unauthorised Access / Data Breach",
    "Malicious App / Malware",
  ],
  "Cryptocurrency Crime": ["Cryptocurrency Fraud"],
  "Any Other Cyber Crime": ["Other"],
};

export const FINANCIAL_CATEGORY = "Online Financial Fraud";

export const BANKS = [
  "State Bank of India",
  "HDFC Bank",
  "ICICI Bank",
  "Axis Bank",
  "Punjab National Bank",
  "Bank of Baroda",
  "Kotak Mahindra Bank",
  "Canara Bank",
  "Union Bank of India",
  "Bank of Maharashtra",
  "Paytm Payments Bank",
  "Other",
];

export const STATES: Record<string, string[]> = {
  Maharashtra: ["Nashik", "Mumbai", "Pune"],
  Karnataka: ["Bengaluru Urban", "Mysuru"],
  Delhi: ["New Delhi", "South Delhi"],
};

// Prevention tips matched to the crime type (the "Awareness" upgrade).
export const PREVENTION_TIPS: Record<string, string[]> = {
  "Fraud Call / Vishing (fake KYC, fake bank call)": [
    "Banks never ask for OTP, PIN or card CVV over a call.",
    "KYC is never updated over a phone call or a link in an SMS.",
    "Hang up and call the number printed on the back of your card.",
  ],
  "UPI Related Frauds": [
    "You never need to enter your UPI PIN to receive money.",
    "Do not scan QR codes sent by strangers to 'receive' a payment.",
    "Check the payee name before you approve any collect request.",
  ],
  "Online Job Fraud": [
    "Real employers never ask you to pay to get a job or a task.",
    "'Like videos and earn' tasks on Telegram are a known scam pattern.",
  ],
  "Investment / Trading Scam": [
    "Guaranteed high returns are the biggest warning sign.",
    "Check that the platform is SEBI-registered before investing.",
  ],
  "Digital Arrest Scam": [
    "No police, CBI or customs officer arrests anyone over a video call.",
    "Government agencies never ask you to transfer money to 'verify' it.",
  ],
  Sextortion: [
    "Do not pay. Paying almost always leads to more demands.",
    "Keep the chats as evidence, then block and report the account.",
  ],
  default: [
    "Never share OTPs, PINs or passwords with anyone.",
    "Check any suspicious number, UPI ID or link on the Scam Checker first.",
    "Turn on two-factor authentication on email and social media.",
  ],
};
