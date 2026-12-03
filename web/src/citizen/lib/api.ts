// Single entry point the UI uses for data: Joshua's FastAPI back end (api/openapi.json),
// at NEXT_PUBLIC_API_URL (default http://localhost:8000). Responses are adapted to the
// UI types in ./types.
//
// Dev auth: the API trusts the X-Demo-User header (a users.id) when SUPABASE_JWT_SECRET is
// unset. NEXT_PUBLIC_DEMO_USER_ID is the citizen (seed: "Demo Ramesh"), and
// NEXT_PUBLIC_DEMO_ADMIN_ID the I4C admin that may switch the server's demo mode.

import type {
  AiCheck, CaseEvent, ChatTurn, Classification, Complaint, Entity, EntityType, EvidenceFile, ExtractedEvidence,
  Level, NewComplaintInput, Notification, ScamCheckResult, Status, Verdict,
} from "./types";
import { CATEGORIES } from "./categories";
import { DEFAULT_DEMO, type DemoSettings } from "./sla";

const BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const DEMO_USER = process.env.NEXT_PUBLIC_DEMO_USER_ID ?? "36";
const DEMO_ADMIN = process.env.NEXT_PUBLIC_DEMO_ADMIN_ID ?? "34";

async function http<T>(path: string, init?: RequestInit & { as?: string }): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      "X-Demo-User": init?.as ?? DEMO_USER,
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      const d = body.detail ?? body.message;
      if (typeof d === "string") msg = d;
      else if (Array.isArray(d) && d[0]?.msg) msg = d[0].msg;
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}

/**
 * An abort signal that fires after `ms` or when `outer` aborts. Hand-rolled because
 * AbortSignal.any / AbortSignal.timeout are missing in older Android WebViews and Safari < 17.4.
 */
function deadline(ms: number, outer?: AbortSignal): AbortSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("The request timed out.", "TimeoutError")), ms);
  const stop = () => clearTimeout(timer);
  controller.signal.addEventListener("abort", stop, { once: true });
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener("abort", () => controller.abort(outer.reason), { once: true });
  }
  return controller.signal;
}

/** Server-side speech to text (Whisper). `language` is a 2-letter app language code, e.g. "hi". */
export async function transcribeSpeech(audio: Blob, language: string, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.append("file", audio, "recording.wav");
  const result = await http<{ text: string }>(`/ai/transcribe/${encodeURIComponent(language)}`, {
    method: "POST",
    body: form,
    signal: deadline(45_000, signal),
  });
  return result.text;
}

// ------------------------------------------------------------------ API shapes (subset)

type ApiEntity = { type: Exclude<EntityType, "amount">; value: string };
interface ApiEvent {
  id: number;
  action_code: string;
  note: string | null;
  actor_role: string | null;
  from_level: number | null;
  to_level: number | null;
  created_at: string;
}
interface ApiComplaint {
  bank_hold: { status: string; victim_bank: string; amount: number } | null;
  id: number;
  ack_no: string;
  status: Status | "info_requested";
  category: string;
  subcategory: string;
  category_label: string;
  subcategory_label: string;
  ai_confidence: number;
  ai_summary: string | null;
  amount_lost: number;
  golden_hour: boolean;
  transaction_at: string | null;
  level: number;
  owner_label: string;
  sla: { due_at: string | null; seconds_left: number | null; paused: boolean };
  events: ApiEvent[];
  entities: ApiEntity[];
  can_request_escalation: boolean;
  created_at: string;
}

// ------------------------------------------------------------------ category mapping

// UI subcategory -> API taxonomy key (api/app/ai/taxonomy.py).
const TO_API: Record<string, string> = {
  "UPI Related Frauds": "upi_fraud",
  "Fraud Call / Vishing (fake KYC, fake bank call)": "fake_kyc_fraud",
  "Debit / Credit Card Fraud": "debit_credit_card_fraud",
  "Internet Banking Related Fraud": "internet_banking_fraud",
  "E-Wallet Related Fraud": "upi_fraud",
  "Customer Care Fraud": "customer_care_fraud",
  "Investment / Trading Scam": "investment_trading_scam",
  "Online Job Fraud": "job_scam",
  "Loan App Fraud": "loan_app_fraud",
  "Digital Arrest Scam": "digital_arrest",
  "E-commerce / Online Shopping Fraud": "e_commerce_fraud",
  "Lottery / Gift Scam": "lottery_gift_scam",
  "SIM Swap / OTP Fraud": "sim_swap_otp_fraud",
  Sextortion: "sextortion",
  "Sexually Explicit Content": "morphed_images",
  "Cyber Stalking / Harassment": "cyber_bullying_stalking",
  "Fake / Impersonating Profile": "fake_profile_impersonation",
  "Cyber Bullying": "cyber_bullying_stalking",
  "Account Hacked": "account_hacked",
  "Email Hacking": "email_compromise",
  Ransomware: "ransomware",
  "Unauthorised Access / Data Breach": "data_breach",
  "Malicious App / Malware": "malware_apk",
  "Cryptocurrency Fraud": "investment_trading_scam",
  Other: "other",
};
// First UI label wins for API keys that several UI labels map to.
const FROM_API: Record<string, string> = {};
for (const [ui, key] of Object.entries(TO_API)) FROM_API[key] ??= ui;

function uiCategory(apiSub: string, fallbackLabel: string): { category: string; subcategory: string } {
  const sub = FROM_API[apiSub];
  const category = sub && Object.keys(CATEGORIES).find((c) => CATEGORIES[c].includes(sub));
  if (sub && category) return { category, subcategory: sub };
  return { category: "Any Other Cyber Crime", subcategory: fallbackLabel || "Other" };
}

// ------------------------------------------------------------------ adapters

/** The API sends naive UTC datetimes; mark them as UTC so the browser converts correctly. */
const utc = (s: string) => (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);

const ROLE_LABEL: Record<string, string> = {
  citizen: "You",
  io: "Investigating Officer",
  sho: "Station In-charge (SHO)",
  sp: "District SP / DCP Cyber",
  state_nodal: "State Nodal Officer",
  i4c_admin: "I4C, Ministry of Home Affairs",
  bank: "Bank",
};

const EVENT_MAP: Record<string, { code: CaseEvent["action_code"]; note: string }> = {
  submit: { code: "submitted", note: "Complaint submitted." },
  auto_assign: { code: "assigned", note: "Assigned to the cyber cell." },
  assign_io: { code: "assigned", note: "A new investigating officer was assigned." },
  acknowledge: { code: "acknowledged", note: "The officer acknowledged your complaint." },
  under_review: { code: "acknowledged", note: "Your complaint is under review." },
  bank_contacted: { code: "bank_hold_requested", note: "The bank has been contacted to hold the money." },
  suspect_account_frozen: { code: "bank_hold_placed", note: "The suspect's account has been frozen." },
  info_requested: { code: "info_requested", note: "The officer needs more information from you." },
  info_provided: { code: "submitted", note: "You sent the requested information." },
  fir_registered: { code: "action_taken", note: "FIR registered." },
  action_taken: { code: "action_taken", note: "Action taken on your complaint." },
  escalated: { code: "escalated", note: "Deadline missed: escalated to the next level." },
  citizen_escalation: { code: "citizen_escalation", note: "You requested escalation." },
  citizen_reminder: { code: "info_requested", note: "Reminder sent to you." },
  close: { code: "closed", note: "Complaint closed." },
  auto_close: { code: "closed", note: "Complaint closed automatically." },
  reopen: { code: "submitted", note: "Complaint reopened." },
  bank_hold_update: { code: "bank_hold_requested", note: "Bank hold updated." },
  feedback: { code: "closed", note: "You rated the resolution." },
  low_rating_review: { code: "closed", note: "Low rating: sent for senior review." },
};
// Events that (re)start the SLA clock, used to draw the progress bar.
const CLOCK_START = new Set(["submit", "auto_assign", "assign_io", "acknowledge", "under_review", "bank_contacted",
  "suspect_account_frozen", "fir_registered", "action_taken", "escalated", "citizen_escalation", "info_provided"]);

// What this device submitted that the citizen view of the API doesn't return
// (narrative, local evidence hashes, bank/UTR, contact) plus 1930 call-back requests.
interface LocalExtra {
  story: string;
  evidence: EvidenceFile[];
  citizen: Complaint["citizen"];
  bank: string;
  utr: string;
  callback: boolean;
  feedback?: { rating: number; review: boolean };
}
const EXTRA_KEY = "cs_live_extra_v1";
function extras(): Record<string, LocalExtra> {
  try {
    return JSON.parse(localStorage.getItem(EXTRA_KEY) || "{}");
  } catch {
    return {};
  }
}
function saveExtra(ack: string, patch: Partial<LocalExtra>) {
  const all = extras();
  const empty: LocalExtra = { story: "", evidence: [], citizen: { name: "", phone: "", state: "", district: "" }, bank: "", utr: "", callback: false };
  all[ack] = { ...empty, ...all[ack], ...patch };
  try {
    localStorage.setItem(EXTRA_KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked */
  }
}

const ackToId = new Map<string, number>();

function toComplaint(a: ApiComplaint): Complaint {
  ackToId.set(a.ack_no, a.id);
  const x = extras()[a.ack_no];
  const level = Math.max(0, Math.min(4, a.level)) as Level;
  // sla_breach is always followed by an "escalated" event with the same note; show it once.
  const events: CaseEvent[] = a.events.filter((e) => e.action_code !== "sla_breach").map((e) => {
    const m = EVENT_MAP[e.action_code] ?? { code: "action_taken" as const, note: e.action_code.replace(/_/g, " ") };
    let note = e.note?.trim() || m.note;
    if (e.action_code === "auto_assign" && e.note) note = `Assigned to ${e.note}.`;
    if (e.action_code === "citizen_escalation" && e.note) note = `You requested escalation: "${e.note}"`;
    return {
      id: String(e.id),
      at: utc(e.created_at),
      actor: e.actor_role ? ROLE_LABEL[e.actor_role] ?? e.actor_role : "Cyber Suraksha (automatic)",
      action_code: m.code,
      note,
      from_level: e.from_level ?? undefined,
      to_level: e.to_level ?? undefined,
    } as CaseEvent;
  });

  // SLA: the API gives the deadline; the clock started at the latest clock-start event.
  const now = Date.now();
  const due = a.sla.due_at ? new Date(utc(a.sla.due_at)).getTime() : now + (a.sla.seconds_left ?? 0) * 1000;
  const starts = a.events.filter((e) => CLOCK_START.has(e.action_code)).map((e) => new Date(utc(e.created_at)).getTime());
  const start = Math.min(due - 1000, starts.length ? Math.max(...starts) : new Date(utc(a.created_at)).getTime());

  const frozen = a.events.some((e) => e.action_code === "suspect_account_frozen");
  const contacted = a.events.some((e) => e.action_code === "bank_contacted");
  const HOLD = ["sent", "received", "on_hold", "rejected"];
  const holdStatus = (a.bank_hold && HOLD.includes(a.bank_hold.status) ? a.bank_hold.status : frozen ? "on_hold" : contacted ? "received" : "sent") as NonNullable<Complaint["bank_hold"]>["status"];
  const utr = x?.utr || a.entities.find((e) => e.type === "txn_id")?.value || "";
  const { category, subcategory } = uiCategory(a.subcategory, a.subcategory_label);

  return {
    ack_no: a.ack_no,
    created_at: utc(a.created_at),
    story: x?.story || a.ai_summary || "",
    language: "en",
    category,
    subcategory,
    ai_confidence: a.ai_confidence,
    amount_lost: a.amount_lost,
    txn_time: a.transaction_at ? utc(a.transaction_at) : null,
    golden_hour: a.golden_hour,
    status: a.status === "info_requested" ? "under_investigation" : a.status,
    level,
    owner: a.owner_label,
    sla_due_at: new Date(due).toISOString(),
    sla_started_at: new Date(start).toISOString(),
    paused: a.sla.paused,
    citizen: x?.citizen ?? { name: "", phone: "", state: "", district: "" },
    suspect: a.entities,
    evidence: x?.evidence ?? [],
    events,
    bank_hold:
      a.bank_hold || (a.golden_hour && a.amount_lost > 0 && (frozen || contacted))
        ? {
            status: holdStatus,
            bank: a.bank_hold?.victim_bank || x?.bank || "Your bank",
            amount: a.bank_hold?.amount ?? a.amount_lost,
            utr,
            suspect: a.entities.find((e) => e.type === "upi" || e.type === "account")?.value ?? "",
            updated_at: events.at(-1)?.at ?? utc(a.created_at),
          }
        : null,
    callback_requested: !!x?.callback,
    citizen_escalations: a.events
      .filter((e) => e.action_code === "citizen_escalation" && e.from_level != null)
      .map((e) => e.from_level as Level),
    server_id: a.id,
    server_can_escalate: a.can_request_escalation,
    info_request:
      a.status === "info_requested"
        ? [...a.events].reverse().find((e) => e.action_code === "info_requested")?.note?.trim() || EVENT_MAP.info_requested.note
        : null,
  };
}

function toExtracted(r: {
  fields: Record<string, unknown> | null;
  entities: ApiEntity[];
  amounts: number[];
}, raw: string): ExtractedEvidence {
  const f = (r.fields ?? {}) as Partial<Record<"amount" | "utr" | "payer_vpa" | "payee_vpa" | "timestamp" | "bank", string | number | null>>;
  const first = (t: string) => r.entities.find((e) => e.type === t)?.value ?? null;
  const entities: Entity[] = [...r.entities];
  const amount = (f.amount as number | null) ?? r.amounts[0] ?? null;
  if (amount != null) entities.push({ type: "amount", value: String(amount) });
  return {
    amount,
    utr: (f.utr as string | null) ?? first("txn_id"),
    payer_vpa: (f.payer_vpa as string | null) ?? null,
    payee_vpa: (f.payee_vpa as string | null) ?? first("upi"),
    timestamp: (f.timestamp as string | null) ?? null,
    bank: (f.bank as string | null) ?? null,
    entities,
    raw_text: raw,
  };
}

// ------------------------------------------------------------------ AI (A2, A3)

export async function classify(story: string, language: string): Promise<Classification> {
  void language; // the server detects the language itself
  const r = await http<{ subcategory: string; subcategory_label: string; confidence: number; summary_en: string; source: string }>(
    "/ai/classify",
    { method: "POST", body: JSON.stringify({ text: story }) },
  );
  const { category, subcategory } = uiCategory(r.subcategory, r.subcategory_label);
  // The rules fallback echoes the story as its "summary"; only show a real AI summary.
  return { category, subcategory, confidence: r.confidence, reasons: r.source === "llm" && r.summary_en ? [r.summary_en] : [] };
}

const UPLOAD_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function ocrImage(file: File, onProgress?: (p: number) => void): Promise<string> {
  const { recognize } = await import("tesseract.js");
  const result = await recognize(file, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress);
    },
  });
  return result.data.text;
}

/**
 * Hashes the file (A4) and extracts fields (A3). With the back end, images and
 * PDFs are uploaded to POST /evidence (stored privately, hashed and OCR'd on the
 * server); if the server can't read it, OCR runs on the device instead.
 */
export async function processEvidence(file: File, onProgress?: (p: number) => void): Promise<EvidenceFile> {
  const buf = await file.arrayBuffer();
  const sha256 = await sha256Hex(buf);
  const base: EvidenceFile = {
    id: Math.random().toString(36).slice(2, 10),
    name: file.name,
    size: file.size,
    mime: file.type || "application/octet-stream",
    sha256,
    uploaded_at: new Date().toISOString(),
    extracted: null,
  };

  let uploaded: EvidenceFile | null = null;
  if (UPLOAD_TYPES.has(file.type)) {
    const fd = new FormData();
    fd.append("file", file, file.name);
    const r = await http<{
      id: number; sha256: string; uploaded_at: string; ocr_text: string | null;
      extraction: { fields: Record<string, unknown> | null; entities: ApiEntity[]; amounts: number[] } | null;
    }>("/evidence", { method: "POST", body: fd }).catch(() => null); // too big, rate-limited, offline: keep it on the device
    if (r) {
      uploaded = { ...base, server_id: r.id, sha256: r.sha256, uploaded_at: utc(r.uploaded_at) };
      if (r.extraction && r.ocr_text?.trim()) return { ...uploaded, extracted: toExtracted(r.extraction, r.ocr_text) };
    }
  }

  let text = "";
  if (file.type.startsWith("image/")) {
    try {
      text = await ocrImage(file, onProgress);
    } catch {
      text = "";
    }
  } else if (file.type.startsWith("text/") || /\.(txt|csv)$/i.test(file.name)) {
    text = new TextDecoder().decode(buf);
  }
  const result = uploaded ?? base;
  if (!text.trim()) return result;
  return { ...result, extracted: await extractFromText(text) };
}

export async function extractFromText(text: string): Promise<ExtractedEvidence> {
  try {
    const r = await http<{ fields: Record<string, unknown> | null; entities: ApiEntity[]; amounts: number[] }>(
      "/ai/extract",
      { method: "POST", body: JSON.stringify({ text: text.slice(0, 20000) }) },
    );
    return toExtracted(r, text);
  } catch {
    // The file is still attached with its hash; the citizen types the details instead.
    return toExtracted({ fields: null, entities: [], amounts: [] }, text);
  }
}

// ------------------------------------------------------------------ complaints (D1-D5)

const API_ENTITY_TYPES = new Set(["upi", "phone", "url", "account", "txn_id", "email"]);

// The API routes a complaint to a station by pincode (demo directory: api/data/pincodes.csv).
// When the citizen gives none, the district they picked stands in for it.
const DISTRICT_PIN: Record<string, string> = {
  Nashik: "422001",
  Mumbai: "400001",
  "Bengaluru Urban": "560001",
  Mysuru: "570001",
  "New Delhi": "110001",
  "South Delhi": "110017",
};

export async function createComplaint(input: NewComplaintInput): Promise<Complaint> {
  const entities = input.suspect.filter((e) => API_ENTITY_TYPES.has(e.type) && e.value.trim());
  if (input.utr.trim()) entities.push({ type: "txn_id", value: input.utr.trim() });
  // Bank and UTR have no field of their own yet; put them in the narrative so the officer sees them.
  const extra = [input.bank && `Bank: ${input.bank}`, input.utr && `UTR: ${input.utr}`].filter(Boolean).join(". ");
  const sub = TO_API[input.subcategory];
  const typed = input.citizen.pincode?.trim();
  const fallbackPin = DISTRICT_PIN[input.citizen.district];
  const post = (pincode: string | undefined) => http<ApiComplaint>("/complaints", {
    method: "POST",
    body: JSON.stringify({
      pincode,
      narrative: extra ? `${input.story.trim()}\n\n${extra}.` : input.story.trim(),
      language: input.language,
      category: undefined,
      subcategory: sub,
      ai_confidence: input.ai_confidence,
      category_overridden: false,
      amount_lost: input.amount_lost,
      transaction_at: input.txn_time ? new Date(input.txn_time).toISOString() : null,
      entities,
      evidence_ids: input.evidence.map((e) => e.server_id).filter((id): id is number => id != null),
    }),
  });
  let a: ApiComplaint;
  try {
    a = await post(typed && /^[1-9]\d{5}$/.test(typed) ? typed : fallbackPin);
  } catch (e) {
    // A pincode outside the demo directory must not block the complaint: retry by district.
    if (!(e instanceof Error && /pincode/i.test(e.message))) throw e;
    a = await post(typed && typed !== fallbackPin ? fallbackPin : undefined).catch(() => post(undefined));
  }
  saveExtra(a.ack_no, { story: input.story, evidence: input.evidence, citizen: input.citizen, bank: input.bank, utr: input.utr });
  // B2: Golden Hour cases ask the victim's bank to hold the money straight away (simulated).
  if (a.golden_hour && input.bank) {
    try {
      await http(`/complaints/${a.id}/bank-hold`, { method: "POST", body: JSON.stringify({ victim_bank: input.bank }) });
      return toComplaint(await http<ApiComplaint>(`/complaints/${a.id}`));
    } catch {
      /* the complaint is filed; the tracker still offers 1930 */
    }
  }
  return toComplaint(a);
}

async function idFor(ack: string): Promise<number | null> {
  if (!ackToId.has(ack)) await listMyComplaints();
  return ackToId.get(ack) ?? null;
}

export async function getComplaint(ack: string): Promise<Complaint | null> {
  try {
    const id = await idFor(ack.trim().toUpperCase());
    return id == null ? null : toComplaint(await http<ApiComplaint>(`/complaints/${id}`));
  } catch {
    return null;
  }
}

/** The API scopes the list to the signed-in citizen. */
export async function listMyComplaints(): Promise<Complaint[]> {
  return (await http<ApiComplaint[]>("/complaints")).map(toComplaint);
}

export async function requestEscalation(ack: string, reason: string): Promise<Complaint> {
  const id = await idFor(ack);
  if (id == null) throw new Error("Complaint not found");
  return toComplaint(await http<ApiComplaint>(`/complaints/${id}/escalate`, { method: "POST", body: JSON.stringify({ reason }) }));
}

/** Rule 3: answer the officer's question; the paused SLA clock restarts with the time that was left. */
export async function provideInfo(ack: string, note: string): Promise<Complaint> {
  const id = await idFor(ack);
  if (id == null) throw new Error("Complaint not found");
  return toComplaint(await http<ApiComplaint>(`/complaints/${id}/info`, { method: "POST", body: JSON.stringify({ note }) }));
}

/** B3: asks 1930 to call back (simulated on the server). The API has no GET for it, so the device remembers it. */
export async function requestCallback(ack: string): Promise<Complaint> {
  const id = await idFor(ack);
  if (id == null) throw new Error("Complaint not found");
  const digits = (extras()[ack]?.citizen.phone ?? "").replace(/\D/g, "");
  const phone = digits.length === 10 ? `+91${digits}` : digits.length >= 10 && digits.length <= 15 ? digits : undefined;
  await http(`/complaints/${id}/callback`, { method: "POST", body: JSON.stringify({ phone }) });
  saveExtra(ack, { callback: true });
  const c = await getComplaint(ack);
  if (!c) throw new Error("Complaint not found");
  return c;
}

export async function getNotifications(ack?: string): Promise<Notification[]> {
  const id = ack ? await idFor(ack) : null;
  const rows = await http<{ id: number; complaint_id: number | null; channel: string; message: string; created_at: string }[]>("/notifications");
  const idToAck = new Map([...ackToId].map(([k, v]) => [v, k]));
  return rows
    .filter((n) => !ack || n.complaint_id === id)
    .map((n) => ({
      id: String(n.id),
      at: utc(n.created_at),
      channel: (["sms", "whatsapp", "email"].includes(n.channel) ? n.channel : "sms") as Notification["channel"],
      ack_no: (n.complaint_id != null && idToAck.get(n.complaint_id)) || ack || "",
      text: n.message,
    }));
}

/** `code` maps to the i18n keys esc_closed / esc_top / esc_already / esc_wait. */
export type EscalationBlock = "" | "closed" | "top" | "already" | "wait";

/** The server decides (rule 6); `code` only picks the message to explain why not. */
export function canCitizenEscalate(c: Complaint): { ok: boolean; reason: string; code: EscalationBlock } {
  if (c.server_can_escalate) return { ok: true, code: "", reason: "" };
  if (c.status === "closed") return { ok: false, code: "closed", reason: "" };
  if (c.level >= 4) return { ok: false, code: "top", reason: "" };
  if (c.citizen_escalations.includes(c.level)) return { ok: false, code: "already", reason: "" };
  return { ok: false, code: "wait", reason: "" };
}

// ------------------------------------------------------------------ scam checker (C1, C2)

export async function scamCheck(input: string): Promise<ScamCheckResult> {
  const r = await http<{
    verdict: "safe" | "suspicious" | "reported_scam";
    reasons: string[];
    identifiers: { type: EntityType; value: string; verdict: "safe" | "suspicious" | "reported_scam"; report_count: number; reasons: string[] }[];
    ai?: AiCheck | null;
  }>("/checker/check", {
    method: "POST", body: JSON.stringify({ text: input }), as: DEMO_USER, signal: deadline(25_000),
  });
  const v = (x: string): Verdict => (x === "reported_scam" ? "reported" : (x as Verdict));
  // Per-identifier reasons come back prefixed with "<value>: "; the rest are message-level signals.
  const prefixed = (s: string) => r.identifiers.some((i) => s.startsWith(`${i.value}: `));
  return {
    verdict: v(r.verdict),
    summary: "",
    checks: r.identifiers.map((i) => ({ entity: { type: i.type, value: i.value }, verdict: v(i.verdict), reasons: i.reasons, report_count: i.report_count })),
    message_signals: r.reasons.filter((s) => !prefixed(s) && !s.startsWith("Nothing matched")),
    ai: r.ai ?? null,
  };
}

/** C1: follow-up question about a checked message. Throws when the AI is unavailable. */
export async function askAssistant(message: string, history: ChatTurn[], question: string): Promise<{ answer: string; model: string }> {
  return http("/checker/ask", {
    method: "POST",
    body: JSON.stringify({ message, history: history.slice(-10), question }),
    as: DEMO_USER,
  });
}

/** C4: adds a report to the suspect registry. Reporting the same identifier twice is not an error. */
export async function reportSuspect(entity: Entity, note: string): Promise<void> {
  if (!API_ENTITY_TYPES.has(entity.type)) throw new Error("This kind of identifier can't be reported.");
  try {
    await http("/checker/report", { method: "POST", body: JSON.stringify({ type: entity.type, value: entity.value, note: note || null }) });
  } catch (e) {
    if (!(e instanceof Error && /already reported/i.test(e.message))) throw e;
  }
}

// ------------------------------------------------------------------ feedback (D6)

export function getFeedback(ack: string): { rating: number; review: boolean } | null {
  return extras()[ack]?.feedback ?? null;
}

/** Rate a closed complaint (1-5). A rating of 2 or less sends the case for supervisor review. */
export async function submitFeedback(ack: string, rating: number, comment: string): Promise<{ rating: number; review: boolean }> {
  const id = await idFor(ack);
  if (id == null) throw new Error("Complaint not found");
  const r = await http<{ rating: number; review_requested: boolean }>(`/complaints/${id}/feedback`, {
    method: "POST",
    body: JSON.stringify({ rating, comment: comment.trim() || null }),
  });
  const fb = { rating, review: r.review_requested };
  saveExtra(ack, { feedback: fb });
  return fb;
}

// ------------------------------------------------------------------ awareness (F2)

export interface Trend {
  label: string; // UI subcategory (English, translate with tx)
  count: number | null;
  tip: string; // English, translate with tx
}

/** Scams reported most in the last 7 days, each with a prevention tip. */
export async function getTrends(): Promise<Trend[]> {
  const rows = await http<{ subcategory: string; label: string; count: number; prevention_tip: string }[]>("/public/trends");
  return rows.map((r) => ({ label: uiCategory(r.subcategory, r.label).subcategory, count: r.count, tip: r.prevention_tip }));
}

// ------------------------------------------------------------------ demo mode

const DEMO_KEY = "cs_demo_v1";

/** The footer's demo-mode switch, remembered on this device. */
export function getDemo(): DemoSettings {
  if (typeof window === "undefined") return DEFAULT_DEMO;
  try {
    const v = localStorage.getItem(DEMO_KEY);
    return v ? (JSON.parse(v) as DemoSettings) : DEFAULT_DEMO;
  } catch {
    return DEFAULT_DEMO;
  }
}

/** Saves the setting on this device and switches the server's demo clock. */
export function setDemo(d: DemoSettings) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(d));
  } catch {
    /* storage blocked */
  }
  http("/admin/demo-mode", {
    method: "PUT",
    as: DEMO_ADMIN,
    body: JSON.stringify({ enabled: d.enabled, seconds_per_hour: d.secondsPerHour }),
  }).catch(() => undefined);
}

// ------------------------------------------------------------------ public dashboard (F1)

export interface StateStats {
  state: string;
  complaints: number;
  medianFirstResponseHours: number | null;
  slaCompliancePercent: number | null;
  escalationsByLevel: Record<number, number>; // escalations *to* level 1-4
}

/** Anonymised per-state figures from GET /public/stats (no auth, cached 60 s on the server). */
export async function getPublicStats(): Promise<StateStats[]> {
  const rows = await http<{
    state: string;
    complaints: number;
    median_first_response_hours: number | null;
    sla_compliance_percent: number | null;
    escalations_by_level: Record<string, number>;
  }[]>("/public/stats");
  return rows.map((r) => ({
    state: r.state,
    complaints: r.complaints,
    medianFirstResponseHours: r.median_first_response_hours,
    slaCompliancePercent: r.sla_compliance_percent,
    escalationsByLevel: Object.fromEntries(Object.entries(r.escalations_by_level).map(([k, v]) => [Number(k), v])),
  }));
}
