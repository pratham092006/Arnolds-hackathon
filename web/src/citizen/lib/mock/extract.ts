// Entity extraction from OCR text / pasted SMS (A3, C1). Regex-based fallback
// for the LLM extractor. Missing fields stay null; we never guess.

import type { Entity, ExtractedEvidence } from "../types";
import { BANKS } from "../categories";

const UPI_RE = /\b[a-z0-9._-]{2,256}@(?:ybl|ibl|axl|okaxis|oksbi|okicici|okhdfcbank|paytm|upi|apl|axisbank|sbi|icici|hdfcbank|kotak|yesbank|fbl|ptyes|ptsbi|waaxis|wasbi|freecharge|airtel|jio|indus|pnb|boi|barodampay|[a-z]{2,15})\b/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|net|org|xyz|top|online|site|info|live|app|link|co|io|cc|ly|me|club|shop|vip)(?:\/[^\s<>"']*)?/gi;
const PHONE_RE = /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g;
const EMAIL_RE = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;
const UTR_RE = /\b(?:utr|upi ref(?:erence)?|ref(?:erence)?|txn|transaction)\s*(?:no\.?|number|id|#)?\s*[:\-]?\s*([a-z0-9]{10,22})\b/gi;
const BARE_UTR_RE = /\b\d{12}\b/g;
const ACCOUNT_RE = /\b(?:a\/c|ac|acct|account)\s*(?:no\.?|number)?\s*[:\-]?\s*([x*\d]{6,18})\b/gi;
const AMOUNT_RE = /(?:₹|rs\.?|inr|rupees)\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:rs|rupees|₹|\/-)/gi;
const TIME_RE = /\b(\d{1,2}[\/\-\s](?:\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\/\-\s,]+\d{2,4})(?:[,\s]+(?:at\s+)?(\d{1,2}:\d{2}(?:\s?[ap]m)?))?/i;

function uniq(entities: Entity[]): Entity[] {
  const seen = new Set<string>();
  return entities.filter((e) => {
    const k = `${e.type}:${e.value.toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function normPhone(p: string) {
  const d = p.replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

export function extractEntities(text: string): Entity[] {
  const out: Entity[] = [];
  const emails = new Set<string>();

  for (const m of text.matchAll(EMAIL_RE)) {
    // Emails whose domain looks like a real domain (has a dot) are emails, not UPI IDs.
    emails.add(m[0].toLowerCase());
  }
  for (const m of text.matchAll(UPI_RE)) {
    const v = m[0].toLowerCase();
    if (emails.has(v) && /\.[a-z]{2,}$/.test(v)) continue;
    out.push({ type: "upi", value: v });
  }
  for (const e of emails) out.push({ type: "email", value: e });

  for (const m of text.matchAll(URL_RE)) {
    const v = m[0].replace(/[).,;]+$/, "");
    if (v.includes("@")) continue;
    if (/^\d+(\.\d+)+$/.test(v)) continue; // amounts like 40.00
    out.push({ type: "url", value: v });
  }
  for (const m of text.matchAll(PHONE_RE)) out.push({ type: "phone", value: normPhone(m[0]) });
  for (const m of text.matchAll(UTR_RE)) out.push({ type: "txn_id", value: m[1].toUpperCase() });
  if (!out.some((e) => e.type === "txn_id")) {
    for (const m of text.matchAll(BARE_UTR_RE)) out.push({ type: "txn_id", value: m[0] });
  }
  for (const m of text.matchAll(ACCOUNT_RE)) out.push({ type: "account", value: m[1] });

  return uniq(out);
}

export function extractAmount(text: string): number | null {
  let best: number | null = null;
  for (const m of text.matchAll(AMOUNT_RE)) {
    const n = parseFloat((m[1] ?? m[2] ?? "").replace(/,/g, ""));
    if (!isNaN(n) && n > 0 && (best === null || n > best)) best = n;
  }
  return best;
}

export function extractEvidence(text: string): ExtractedEvidence {
  const entities = extractEntities(text);
  const lower = text.toLowerCase();
  const upis = entities.filter((e) => e.type === "upi").map((e) => e.value);
  const bank =
    BANKS.find((b) => b !== "Other" && lower.includes(b.toLowerCase())) ??
    (lower.includes("sbi") ? "State Bank of India" : lower.includes("hdfc") ? "HDFC Bank" : lower.includes("icici") ? "ICICI Bank" : null);

  // On a payment receipt the payee usually follows "to" / "paid to".
  let payee: string | null = null;
  let payer: string | null = null;
  const toMatch = text.match(/(?:paid to|to|sent to|payee)\s*[:\-]?\s*([a-z0-9._-]+@[a-z]+)/i);
  if (toMatch) payee = toMatch[1].toLowerCase();
  const fromMatch = text.match(/(?:from|payer|debited from)\s*[:\-]?\s*([a-z0-9._-]+@[a-z]+)/i);
  if (fromMatch) payer = fromMatch[1].toLowerCase();
  if (!payee && upis.length) payee = upis.find((u) => u !== payer) ?? null;

  const t = text.match(TIME_RE);
  const utr = entities.find((e) => e.type === "txn_id")?.value ?? null;

  const amount = extractAmount(text);
  const withAmount = amount ? [...entities, { type: "amount" as const, value: String(amount) }] : entities;

  return {
    amount,
    utr,
    payer_vpa: payer,
    payee_vpa: payee,
    timestamp: t ? [t[1], t[2]].filter(Boolean).join(" ") : null,
    bank,
    entities: withAmount,
    raw_text: text,
  };
}
