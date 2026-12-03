// Scam checker mock (C1, C2, C3-lite). The back end replaces this with the
// suspects table, WHOIS and TLS checks; the verdict shape stays the same.

import type { Entity, IdentifierCheck, ScamCheckResult, Verdict } from "../types";
import { extractEntities } from "./extract";

interface SuspectRow {
  value: string;
  type: Entity["type"];
  report_count: number;
  first_seen: string;
  last_seen: string;
  tag: string;
  domain_age_days?: number;
}

// Seed suspect registry. Values here are fictional demo data.
export const SUSPECTS: SuspectRow[] = [
  { value: "hrjobs.task@ybl", type: "upi", report_count: 14, first_seen: "2026-11-02", last_seen: "2026-12-02", tag: "Online job / task scam" },
  { value: "kyc.update.sbi@okaxis", type: "upi", report_count: 9, first_seen: "2026-11-18", last_seen: "2026-12-03", tag: "Fake KYC call" },
  { value: "refund.desk@paytm", type: "upi", report_count: 6, first_seen: "2026-10-11", last_seen: "2026-11-29", tag: "Customer care fraud" },
  { value: "9876501234", type: "phone", report_count: 11, first_seen: "2026-11-15", last_seen: "2026-12-03", tag: "Fake bank KYC caller" },
  { value: "8123456790", type: "phone", report_count: 4, first_seen: "2026-11-20", last_seen: "2026-12-01", tag: "Part-time job WhatsApp" },
  { value: "7000012345", type: "phone", report_count: 22, first_seen: "2026-09-01", last_seen: "2026-12-02", tag: "Digital arrest caller (fake CBI)" },
  { value: "sbi-kyc-update.xyz", type: "url", report_count: 17, first_seen: "2026-11-28", last_seen: "2026-12-03", tag: "Bank phishing page", domain_age_days: 3 },
  { value: "hdfcbank-verify.top", type: "url", report_count: 5, first_seen: "2026-11-25", last_seen: "2026-12-02", tag: "Bank phishing page", domain_age_days: 8 },
  { value: "earndaily-tasks.online", type: "url", report_count: 8, first_seen: "2026-11-10", last_seen: "2026-12-01", tag: "Task-based job scam", domain_age_days: 21 },
];

const TRUSTED_DOMAINS = [
  "sbi.co.in", "onlinesbi.sbi", "hdfcbank.com", "icicibank.com", "axisbank.com", "pnbindia.in", "bankofbaroda.in",
  "kotak.com", "paytm.com", "phonepe.com", "npci.org.in", "incometax.gov.in", "uidai.gov.in", "india.gov.in",
  "cybercrime.gov.in", "sancharsaathi.gov.in", "rbi.org.in", "epfindia.gov.in", "irctc.co.in", "indiapost.gov.in",
];
const BRAND_WORDS = ["sbi", "hdfc", "icici", "axis", "paytm", "phonepe", "npci", "uidai", "aadhaar", "incometax", "irctc", "rbi", "kyc", "epfo", "indiapost"];
const RISKY_TLDS = ["xyz", "top", "online", "site", "info", "live", "link", "click", "vip", "shop", "club", "cc", "buzz", "icu"];
const SHORTENERS = ["bit.ly", "tinyurl.com", "t.ly", "cutt.ly", "is.gd", "rb.gy", "shorturl.at"];

const MESSAGE_SIGNALS: [RegExp, string][] = [
  [/\b(kyc|pan)\b.*\b(update|expire|block|suspend)/i, "Asks you to update KYC/PAN. Banks never do this over SMS links."],
  [/\b(account|card|sim)\b.*\b(block|suspend|deactivat|close)/i, "Threatens to block your account or SIM, a classic pressure tactic"],
  [/\b(urgent|immediately|within 24 ?h|today only|last chance|turant|तुरंत|लगेच)\b/i, "Creates urgency so you act before thinking"],
  [/\b(otp|pin|cvv|password)\b/i, "Mentions OTP / PIN / CVV. Never share these."],
  [/\b(part[- ]?time|work from home|daily earn|earn \d|per day|like (?:videos|youtube)|task)\b/i, "Promises easy money for simple tasks (job scam pattern)"],
  [/\b(registration|joining|security) (fee|deposit|charge)\b/i, "Asks for an upfront fee to get a job or prize"],
  [/\b(lottery|won|winner|prize|cashback|reward)\b/i, "Claims you won a prize or reward you never entered"],
  [/\b(cbi|customs|narcotics|police|arrest|court|ed)\b.*\b(case|warrant|parcel|video call)/i, "Impersonates police or a government agency (digital arrest pattern)"],
  [/\b(electricity|bijli|light)\b.*\b(cut|disconnect)/i, "Threatens an electricity disconnection (bill scam pattern)"],
  [/\b(anydesk|teamviewer|quicksupport|apk)\b/i, "Asks you to install a remote-access app or APK"],
  [/\b(guaranteed|double|high) return/i, "Promises guaranteed high returns (investment scam pattern)"],
];

function hostOf(url: string): string {
  try {
    const u = new URL(url.startsWith("http") ? url : `http://${url}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

function localReports(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("cs_reported_suspects") ?? "{}");
  } catch {
    return {};
  }
}

export function reportSuspectLocal(entity: Entity) {
  try {
    const r = localReports();
    const k = entity.value.toLowerCase();
    r[k] = (r[k] ?? 0) + 1;
    localStorage.setItem("cs_reported_suspects", JSON.stringify(r));
  } catch {
    /* storage unavailable: ignore */
  }
}

function checkEntity(entity: Entity): IdentifierCheck {
  const reasons: string[] = [];
  const key = entity.type === "url" ? hostOf(entity.value) : entity.value.toLowerCase();
  const row = SUSPECTS.find((s) => s.value === key);
  const extra = localReports()[entity.value.toLowerCase()] ?? 0;
  const reportCount = (row?.report_count ?? 0) + extra;
  let verdict: Verdict = "safe";

  if (row || extra) {
    verdict = "reported";
    reasons.push(`Reported ${reportCount} time${reportCount === 1 ? "" : "s"} on the portal${row ? ` (${row.tag})` : ""}`);
    if (row) reasons.push(`Last reported ${row.last_seen}`);
  }

  if (entity.type === "url") {
    const host = key;
    const trusted = TRUSTED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
    if (trusted) {
      reasons.push("Official domain of a known bank or government body");
    } else {
      if (row?.domain_age_days !== undefined) reasons.push(`Domain registered only ${row.domain_age_days} days ago`);
      const tld = host.split(".").pop() ?? "";
      if (RISKY_TLDS.includes(tld)) reasons.push(`Uses a ".${tld}" domain, which scammers often use`);
      if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) reasons.push("Link points to a raw IP address instead of a website name");
      if (SHORTENERS.includes(host)) reasons.push("Shortened link that hides where it really goes");
      if (entity.value.startsWith("http://")) reasons.push("Not secured with HTTPS");
      const brand = BRAND_WORDS.find((b) => host.includes(b));
      if (brand) reasons.push(`Uses the name "${brand.toUpperCase()}" but is not that organisation's official website`);
      const base = host.split(".").slice(-2).join(".");
      const look = TRUSTED_DOMAINS.find((d) => d !== base && levenshtein(base, d) <= 2);
      if (look) reasons.push(`Looks very similar to the real domain ${look}`);
      if (verdict === "safe" && reasons.length) verdict = "suspicious";
    }
  }

  if (entity.type === "upi" && verdict === "safe") {
    if (/(kyc|refund|support|care|helpdesk|lottery|reward|cashback|bank)/i.test(entity.value)) {
      verdict = "suspicious";
      reasons.push("UPI ID impersonates a bank, support desk or reward service");
    }
  }

  if (entity.type === "phone" && verdict === "safe" && /^(140|160)/.test(entity.value)) {
    reasons.push("Telemarketing (140) or official (160) series number");
  }

  if (!reasons.length) reasons.push("No reports found in the suspect registry");
  return { entity, verdict, reasons, report_count: reportCount };
}

export function runScamCheck(input: string): ScamCheckResult {
  const entities = extractEntities(input).filter((e) => e.type !== "amount");
  // A bare 10-digit number or a single UPI ID typed alone.
  if (!entities.length) {
    const t = input.trim();
    if (/^[6-9]\d{9}$/.test(t.replace(/\D/g, "")) && t.replace(/\D/g, "").length === 10) entities.push({ type: "phone", value: t.replace(/\D/g, "") });
    else if (/^[a-z0-9._-]+@[a-z]+$/i.test(t)) entities.push({ type: "upi", value: t.toLowerCase() });
    else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(t)) entities.push({ type: "url", value: t.toLowerCase() });
  }

  const checks = entities.map(checkEntity);
  const signals = MESSAGE_SIGNALS.filter(([re]) => re.test(input)).map(([, s]) => s);

  let verdict: Verdict = "safe";
  if (checks.some((c) => c.verdict === "reported")) verdict = "reported";
  else if (checks.some((c) => c.verdict === "suspicious") || signals.length >= 2) verdict = "suspicious";
  else if (signals.length === 1 && checks.length) verdict = "suspicious";

  const reported = checks.filter((c) => c.verdict === "reported");
  let summary: string;
  if (verdict === "reported") {
    const top = reported.sort((a, b) => b.report_count - a.report_count)[0];
    summary = `Reported scam: ${top.entity.type === "upi" ? "this UPI ID" : top.entity.type === "phone" ? "this number" : top.entity.type === "url" ? "this website" : "this identifier"} appears in ${top.report_count} complaints. Do not pay or reply.`;
  } else if (verdict === "suspicious") {
    summary = "Suspicious: this has the warning signs of a scam. Do not click links, share OTPs or pay anything.";
  } else if (!checks.length && !signals.length) {
    summary = "We couldn't find a phone number, UPI ID or link to check. Paste the full message or the identifier.";
  } else {
    summary = "No reports found. This doesn't guarantee it's safe, so stay careful with OTPs and payments.";
  }

  return { verdict, summary, checks, message_signals: signals };
}
