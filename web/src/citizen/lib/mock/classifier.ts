// Rule-based fallback classifier (PRD risk table: "rule-based classifier as
// backup"). The real back end uses an LLM with JSON-schema output; this keeps
// the demo working offline. Keywords include common Hindi/Marathi words in
// both Devanagari and romanised form.

import type { Classification } from "../types";

interface Rule {
  category: string;
  subcategory: string;
  keywords: string[];
  weight?: number;
}

const RULES: Rule[] = [
  {
    category: "Online Financial Fraud",
    subcategory: "Digital Arrest Scam",
    keywords: ["digital arrest", "cbi", "customs", "narcotics", "arrest warrant", "video call police", "money laundering", "parcel", "ed officer", "अटक"],
    weight: 1.3,
  },
  {
    category: "Online Financial Fraud",
    subcategory: "Fraud Call / Vishing (fake KYC, fake bank call)",
    keywords: ["kyc", "केवायसी", "bank call", "bank se", "account block", "account will be blocked", "otp", "ओटीपी", "anydesk", "teamviewer", "remote app", "customer id", "pan update", "बँक", "बैंक", "ஓடிபி", "வங்கி", "ওটিপি", "ব্যাংক", "ఓటీపీ", "బ్యాంక్", "ઓટીપી", "બેંક", "கேஒய்சி", "কেওয়াইসি", "కేవైసీ", "કેવાયસી"],
  },
  {
    category: "Online Financial Fraud",
    subcategory: "UPI Related Frauds",
    keywords: ["upi", "gpay", "google pay", "phonepe", "paytm", "qr code", "collect request", "@ybl", "@okaxis", "@paytm", "@oksbi", "upi pin", "यूपीआय", "यूपीआई", "யுபிஐ", "ইউপিআই", "యూపీఐ", "યુપીઆઈ"],
  },
  {
    category: "Online Financial Fraud",
    subcategory: "Online Job Fraud",
    keywords: ["job", "part time", "part-time", "work from home", "task", "like videos", "youtube like", "telegram task", "salary", "नोकरी", "नौकरी", "registration fee", "வேலை", "চাকরি", "ఉద్యోగం", "નોકરી"],
  },
  {
    category: "Online Financial Fraud",
    subcategory: "Investment / Trading Scam",
    keywords: ["investment", "trading", "stock tips", "returns", "ipo", "forex", "double money", "गुंतवणूक", "निवेश"],
  },
  {
    category: "Online Financial Fraud",
    subcategory: "Debit / Credit Card Fraud",
    keywords: ["credit card", "debit card", "card", "cvv", "atm", "कार्ड"],
  },
  {
    category: "Online Financial Fraud",
    subcategory: "Customer Care Fraud",
    keywords: ["customer care", "helpline number", "refund", "google search number", "courier", "electricity bill", "बिल"],
  },
  {
    category: "Online Financial Fraud",
    subcategory: "Loan App Fraud",
    keywords: ["loan app", "instant loan", "loan", "morphed", "contacts"],
  },
  {
    category: "Women / Child Related Crime",
    subcategory: "Sextortion",
    keywords: ["sextortion", "nude", "video call recorded", "private video", "intimate", "blackmail", "leak my photos"],
    weight: 1.3,
  },
  {
    category: "Women / Child Related Crime",
    subcategory: "Cyber Stalking / Harassment",
    keywords: ["stalking", "harass", "threat", "abusive messages", "following me"],
  },
  {
    category: "Social Media Related Crime",
    subcategory: "Fake / Impersonating Profile",
    keywords: ["fake profile", "fake account", "impersonat", "my photos used", "fake instagram", "fake facebook"],
  },
  {
    category: "Social Media Related Crime",
    subcategory: "Account Hacked",
    keywords: ["hacked", "hack", "password changed", "cannot login", "account taken", "whatsapp hacked", "instagram hacked"],
  },
  {
    category: "Hacking / Data Breach",
    subcategory: "Ransomware",
    keywords: ["ransomware", "files encrypted", "ransom"],
    weight: 1.3,
  },
  {
    category: "Hacking / Data Breach",
    subcategory: "Email Hacking",
    keywords: ["email hacked", "gmail hacked", "email account"],
  },
  {
    category: "Cryptocurrency Crime",
    subcategory: "Cryptocurrency Fraud",
    keywords: ["crypto", "bitcoin", "usdt", "binance", "wallet address"],
  },
];

const MONEY_WORDS = ["rs", "₹", "rupees", "lost", "debited", "deducted", "transferred", "paid", "गेले", "कट", "पैसे", "रुपये", "பணம்", "ரூபாய்", "টাকা", "డబ్బు", "రూపాయ", "પૈસા", "રૂપિયા"];

export function classifyStory(story: string): Classification {
  const text = story.toLowerCase();
  let best: { rule: Rule; score: number; hits: string[] } | null = null;

  for (const rule of RULES) {
    const hits = rule.keywords.filter((k) => text.includes(k.toLowerCase()));
    if (!hits.length) continue;
    const score = hits.length * (rule.weight ?? 1);
    if (!best || score > best.score) best = { rule, score, hits };
  }

  const mentionsMoney = MONEY_WORDS.some((w) => text.includes(w));

  if (!best) {
    if (mentionsMoney) {
      return {
        category: "Online Financial Fraud",
        subcategory: "UPI Related Frauds",
        confidence: 0.45,
        reasons: ["Money was mentioned, but the type of fraud is unclear"],
      };
    }
    return {
      category: "Any Other Cyber Crime",
      subcategory: "Other",
      confidence: 0.3,
      reasons: ["No strong signal found. Please pick the closest category."],
    };
  }

  const confidence = Math.min(0.97, 0.55 + best.score * 0.12 + (mentionsMoney ? 0.05 : 0));
  return {
    category: best.rule.category,
    subcategory: best.rule.subcategory,
    confidence: Math.round(confidence * 100) / 100,
    reasons: best.hits.slice(0, 4).map((h) => `Mentions "${h}"`),
  };
}
