// Officer console API client. Talks to the FastAPI back end only (no mock): the officer side
// is about real cases. Dev auth: the chosen persona's users.id goes in X-Demo-User.

export const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const KEY = "cs_officer_persona";

export function getPersona(): number | null {
  try {
    const v = localStorage.getItem(KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}
export function setPersona(id: number | null) {
  try {
    if (id == null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(id));
  } catch {
    /* storage blocked */
  }
}

export async function call<T>(path: string, init?: RequestInit & { as?: number }): Promise<T> {
  const as = init?.as ?? getPersona();
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(as != null ? { "X-Demo-User": String(as) } : {}), ...init?.headers },
    });
  } catch {
    // Network down, API stopped, or a server crash (500s carry no CORS headers).
    throw new Error("Could not reach the API, or it hit an error. Check the API terminal and try again.");
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const b = await res.json();
      if (typeof b.detail === "string") msg = b.detail;
      else if (Array.isArray(b.detail) && b.detail[0]?.msg) msg = b.detail[0].msg;
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}

/** The API sends naive UTC datetimes. */
export const utc = (s: string | null | undefined) => (s ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`) : null);

export function fmtLeft(sec: number | null | undefined): string {
  if (sec == null) return "—";
  const neg = sec < 0;
  let s = Math.abs(Math.floor(sec));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const txt = d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${String(s).padStart(2, "0")}s`;
  return neg ? `overdue ${txt}` : txt;
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

// ---------------------------------------------------------------- shapes (api/openapi.json)

export type Role = "citizen" | "io" | "sho" | "sp" | "state_nodal" | "i4c_admin" | "bank";
export interface Me { id: number; role: Role; name: string; station_id: number | null; district_id: number | null; state_id: number | null }
export interface Sla { due_at: string | null; seconds_left: number | null; paused: boolean; breached: boolean; phase: string; golden_hour: boolean }
export interface QueueItem { id: number; ack_no: string; status: string; subcategory_label: string; amount_lost: number; golden_hour: boolean; level: number; sla: Sla; citizen_phone_masked: string | null; created_at: string }
export interface CaseEvent { id: number; action_code: string; note: string | null; actor_role: string | null; from_status: string | null; to_status: string | null; from_level: number | null; to_level: number | null; created_at: string }
export interface OfficerCase {
  id: number; ack_no: string; status: string; category_label: string; subcategory_label: string; ai_confidence: number; ai_summary: string | null;
  amount_lost: number; golden_hour: boolean; transaction_at: string | null; level: number; level_label: string; owner_label: string; sla: Sla;
  events: CaseEvent[]; entities: { type: string; value: string }[]; created_at: string;
  bank_hold: { status: string; victim_bank: string; amount: number } | null;
  narrative: string; citizen_name: string; citizen_phone_masked: string | null; owner_id: number | null; owner_name: string | null;
  contributors: { id: number; name: string; role: Role }[];
  escalation_reports: EscalationReport[];
}
/** Missed-deadline report, filed on every escalation (rule 8). Append-only on the server. */
export interface EscalationReport {
  id: number; complaint_id: number; ack_no: string; kind: "sla_breach" | "citizen_request";
  from_level: number; to_level: number;
  failed_officer_id: number | null; failed_officer_name: string | null; failed_officer_role: Role | null; failed_officer_station: string | null;
  sent_to_id: number | null; sent_to_name: string | null;
  assigned_at: string | null; sla_due_at: string | null; overdue_minutes: number | null;
  acknowledged: boolean; actions_taken: number; times_opened: number; warnings_ignored: number[]; prior_misses: number;
  reason: string; golden_hour: boolean; amount_lost: number; report_text: string; created_at: string;
}
export interface OfficerAccountability {
  officer_id: number; name: string; role: Role; station: string | null; missed_deadlines: number; citizen_escalations: number;
  golden_hour_misses: number; worst_overdue_minutes: number | null; last_miss_at: string | null;
}
export interface Accountability { officers: OfficerAccountability[]; reports: EscalationReport[] }

/** SLA minutes as "12 min", "3 h 5 min", "2.5 days". */
export function fmtMinutes(m: number | null | undefined): string {
  if (m == null) return "—";
  const r = Math.max(0, Math.round(m));
  if (r < 60) return `${r} min`;
  if (r < 48 * 60) return `${Math.floor(r / 60)} h${r % 60 ? ` ${r % 60} min` : ""}`;
  return `${(r / 1440).toFixed(1)} days`;
}
export interface Evidence { id: number; file_name: string | null; size_bytes: number | null; mime_type: string | null; sha256: string; uploaded_at: string; ocr_text: string | null }
export interface EscalationItem { id: number; ack_no: string; subcategory_label: string; golden_hour: boolean; level: number; level_label: string; owner_name: string | null; breached_by: string[]; escalated_at: string | null; open_for_hours: number; sla: Sla }
export interface OfficerOut { id: number; name: string; station_name: string | null; open_cases: number }
export interface Hold { id: number; complaint_id: number; victim_bank: string; amount: number; utr: string | null; suspect_identifier: string | null; status: string; created_at: string; updated_at: string }
export interface Note { id: number; complaint_id: number | null; channel: string; message: string; read: boolean; created_at: string }

export const ROLE_LABEL: Record<Role, string> = {
  citizen: "Citizen", io: "Investigating Officer (L0)", sho: "Station In-charge (L1)", sp: "District SP Cyber (L2)",
  state_nodal: "State Nodal Officer (L3)", i4c_admin: "I4C, MHA (L4)", bank: "Bank fraud desk",
};
export const SUPERVISORS: Role[] = ["sho", "sp", "state_nodal", "i4c_admin"];
export const OFFICERS: Role[] = ["io", ...SUPERVISORS];

// Seeded demo personas (api/app/seed.py prints these IDs). Any users.id works in dev mode.
export const DEMO_PERSONAS = [1, 13, 25, 31, 34, 35];

export const ACTIONS: { code: string; label: string; hint: string }[] = [
  { code: "acknowledge", label: "Acknowledge", hint: "Resets the SLA clock" },
  { code: "bank_contacted", label: "Bank contacted", hint: "Resets the clock, counts as progress" },
  { code: "suspect_account_frozen", label: "Suspect account frozen", hint: "Counts as progress" },
  { code: "fir_registered", label: "FIR registered", hint: "Counts as progress" },
  { code: "under_review", label: "Under review", hint: "Max 3 in a row without progress" },
  { code: "info_requested", label: "Ask citizen for info", hint: "Pauses the clock until they reply" },
  { code: "action_taken", label: "Action taken", hint: "Counts as progress" },
  { code: "close", label: "Close case", hint: "Citizen is asked to rate it" },
];

export const EVENT_LABEL: Record<string, string> = {
  submit: "Filed by citizen", auto_assign: "Auto-assigned", acknowledge: "Acknowledged", under_review: "Under review",
  bank_contacted: "Bank contacted", suspect_account_frozen: "Suspect account frozen", fir_registered: "FIR registered",
  info_requested: "Info requested", info_provided: "Citizen replied", action_taken: "Action taken", close: "Closed",
  assign_io: "New IO assigned", citizen_escalation: "Citizen requested escalation", escalated: "Escalated",
  sla_breach: "SLA breached", sla_warning: "SLA warning", gaming_alert: "Gaming alert", view: "Viewed",
  citizen_reminder: "Reminder to citizen", auto_close: "Auto-closed", reopen: "Reopened", bank_hold_update: "Bank hold update",
  feedback: "Citizen rated", low_rating_review: "Low rating: review",
};
