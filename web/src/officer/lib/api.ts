// Staff-side data layer (officer, supervisor, bank, public dashboard).
// Talks to the FastAPI back end directly; types mirror api/app/schemas.py (see api/openapi.json).
// Dev auth: X-Demo-User = the selected persona's users.id (seed ids below).

import { staffHeaders } from "./session";
import type { Accountability, EscalationReport } from "../api";

export const BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export type Role = "io" | "sho" | "sp" | "state_nodal" | "i4c_admin" | "bank";

export interface Persona {
  id: number;
  name: string;
  role: Role;
  title: string;
}

// Fixed ids printed by `uv run python -m app.seed`.
export const PERSONAS: Persona[] = [
  { id: 1, name: "SI Patil", role: "io", title: "Investigating Officer · Cyber Cell, Nashik" },
  { id: 13, name: "PI Deshmukh", role: "sho", title: "Station In-charge · Cyber Cell, Nashik" },
  { id: 25, name: "SP Nashik", role: "sp", title: "District SP Cyber · Nashik" },
  { id: 31, name: "State Nodal MH", role: "state_nodal", title: "State Nodal Officer · Maharashtra" },
  { id: 34, name: "I4C Admin", role: "i4c_admin", title: "I4C · Ministry of Home Affairs" },
  { id: 35, name: "SBI Fraud Desk", role: "bank", title: "Bank fraud team (simulated)" },
];

export const SUPERVISOR_ROLES: Role[] = ["sho", "sp", "state_nodal", "i4c_admin"];

export interface Sla {
  due_at: string | null;
  seconds_left: number | null;
  paused: boolean;
  breached: boolean;
  phase: "ack" | "action";
  golden_hour: boolean;
}

export interface QueueItem {
  id: number;
  ack_no: string;
  status: string;
  subcategory_label: string;
  amount_lost: number;
  golden_hour: boolean;
  level: number;
  sla: Sla;
  citizen_phone_masked: string | null;
  created_at: string;
  owner_id: number | null;
  owner_name: string | null;
  mine: boolean;
}

export type QueueScope = "area" | "mine";

export interface CaseEvent {
  id: number;
  action_code: string;
  note: string | null;
  actor_role: string | null;
  from_status: string | null;
  to_status: string | null;
  from_level: number | null;
  to_level: number | null;
  created_at: string;
}

export interface StaffUser {
  id: number;
  role: string;
  name: string;
  phone_masked: string | null;
  station_id: number | null;
}

export interface OfficerCase {
  escalation_reports: EscalationReport[];
  id: number;
  ack_no: string;
  status: string;
  category_label: string;
  subcategory_label: string;
  ai_confidence: number;
  ai_summary: string | null;
  amount_lost: number;
  golden_hour: boolean;
  transaction_at: string | null;
  level: number;
  level_label: string;
  owner_label: string;
  sla: Sla;
  timeline: { status: string; label: string; done: boolean; current: boolean; at: string | null }[];
  escalation_history: CaseEvent[];
  events: CaseEvent[];
  entities: { type: string; value: string }[];
  bank_hold: { id: number; status: string; victim_bank: string; amount: number } | null;
  created_at: string;
  narrative: string;
  citizen_name: string;
  citizen_phone_masked: string | null;
  owner_id: number | null;
  owner_name: string | null;
  contributors: StaffUser[];
}

export interface EscalationItem {
  id: number;
  ack_no: string;
  subcategory_label: string;
  golden_hour: boolean;
  level: number;
  level_label: string;
  owner_name: string | null;
  breached_by: string[];
  escalated_at: string | null;
  open_for_hours: number;
  sla: Sla;
}

export interface Officer extends StaffUser {
  station_name: string | null;
  open_cases: number;
}

export interface EvidenceItem {
  id: number;
  file_name: string | null;
  size_bytes: number | null;
  mime_type: string | null;
  sha256: string;
  uploaded_at: string;
  ocr_text: string | null;
}

export interface Hold {
  id: number;
  complaint_id: number;
  victim_bank: string;
  amount: number;
  utr: string | null;
  suspect_identifier: string | null;
  status: "sent" | "received" | "on_hold" | "rejected";
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: number;
  complaint_id: number | null;
  channel: string;
  message: string;
  read: boolean;
  created_at: string;
}

export interface StateStats {
  state: string;
  complaints: number;
  median_first_response_hours: number | null;
  sla_compliance_percent: number | null;
  escalations_by_level: Record<string, number>;
}

export interface Trend {
  subcategory: string;
  label: string;
  count: number;
  prevention_tip: string;
}

export interface DemoMode {
  enabled: boolean;
  seconds_per_hour: number;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function http<T>(path: string, as: number | null, init?: RequestInit): Promise<T> {
  if (!BASE) throw new ApiError(0, "NEXT_PUBLIC_API_URL is not set: the staff screens need the API.");
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...await staffHeaders(as),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) msg = body.detail[0].msg;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return (res.status === 204 ? undefined : res.json()) as Promise<T>;
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  queue: (as: number, scope: QueueScope = "area") => http<QueueItem[]>(`/officer/queue?scope=${scope}`, as),
  case: (as: number, id: number) => http<OfficerCase>(`/officer/cases/${id}`, as),
  act: (as: number, id: number, action_code: string, note: string) =>
    http<OfficerCase>(`/officer/cases/${id}/actions`, as, post({ action_code, note })),
  assign: (as: number, id: number, io_id: number, note: string) =>
    http<OfficerCase>(`/officer/cases/${id}/assign`, as, post({ io_id, note })),
  officers: (as: number) => http<Officer[]>("/officer/officers", as),
  evidence: (as: number, id: number) => http<EvidenceItem[]>(`/officer/cases/${id}/evidence`, as),
  escalations: (as: number) => http<EscalationItem[]>("/supervisor/escalations", as),
  accountability: (as: number) => http<Accountability>("/supervisor/accountability", as),
  holds: (as: number) => http<Hold[]>("/bank/requests", as),
  setHold: (as: number, id: number, status: Hold["status"], note: string) =>
    http<Hold>(`/bank/requests/${id}/status`, as, post({ status, note })),
  notifications: (as: number) => http<Notification[]>("/notifications", as),
  demoMode: (as: number) => http<DemoMode>("/admin/demo-mode", as),
  setDemoMode: (as: number, d: DemoMode) =>
    http<DemoMode>("/admin/demo-mode", as, { method: "PUT", body: JSON.stringify(d) }),
  scan: (as: number) =>
    http<{ escalated: number[]; warned: number[] }>("/admin/escalation/scan", as, { method: "POST" }),
  fastForward: (as: number, ack_no: string) =>
    http<{ complaint_id: number; ack_no: string; from_level: number; level: number }>(
      "/admin/escalation/fast-forward", as, post({ ack_no })),
  stats: () => http<StateStats[]>("/public/stats", null),
  trends: () => http<Trend[]>("/public/trends", null),
};

/** Evidence files need the auth header, so fetch them and open as a blob URL. */
export async function openEvidence(as: number, id: number, filename?: string | null): Promise<void> {
  if (!BASE) return;
  const res = await fetch(`${BASE}/evidence/${id}/file`, { headers: await staffHeaders(as) });
  if (!res.ok) throw new ApiError(res.status, res.status === 409 ? "Integrity check failed: file changed" : "Could not open file");
  const file = await res.blob();
  const bridge = (window as Window & {
    CyberSurakshaEvidence?: { postMessage(message: string): void };
  }).CyberSurakshaEvidence;
  if (bridge) {
    return new Promise<void>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not open the file."));
      reader.onload = () => {
        const data = String(reader.result).split(",", 2)[1];
        bridge.postMessage(JSON.stringify({
          filename: filename || `evidence-${id}`,
          mime: file.type,
          data,
        }));
        resolve();
      };
      reader.readAsDataURL(file);
    });
  }
  const url = URL.createObjectURL(file);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The API sends naive UTC datetimes. */
export const utc = (s: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);

export const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export function ago(s: string): string {
  const sec = Math.max(0, (Date.now() - utc(s).getTime()) / 1000);
  if (sec < 60) return `${Math.round(sec)}s ago`;
  if (sec < 3600) return `${Math.round(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h ago`;
  return `${Math.round(sec / 86400)}d ago`;
}

export const STATUS_LABEL: Record<string, string> = {
  submitted: "Submitted",
  assigned: "Assigned",
  under_investigation: "Under investigation",
  info_requested: "Waiting on citizen",
  action_taken: "Action taken",
  closed: "Closed",
};

export const ACTION_LABEL: Record<string, string> = {
  acknowledge: "Acknowledge",
  under_review: "Under review",
  bank_contacted: "Bank contacted",
  fir_registered: "FIR registered",
  suspect_account_frozen: "Suspect account frozen",
  action_taken: "Action taken",
  info_requested: "Request info from citizen",
  close: "Close case",
};

// Mirrors api/app/domain/state_machine.py so only valid actions are offered.
export function actionsFor(status: string): string[] {
  const open = ["under_review", "bank_contacted", "fir_registered", "suspect_account_frozen", "action_taken", "info_requested"];
  switch (status) {
    case "assigned":
      return ["acknowledge", ...open];
    case "under_investigation":
      return ["acknowledge", ...open, "close"];
    case "action_taken":
      return [...open, "close"];
    default:
      return [];
  }
}

export const EVENT_LABEL: Record<string, string> = {
  submit: "Complaint submitted",
  auto_assign: "Auto-assigned",
  view: "Viewed",
  sla_warning: "SLA warning",
  sla_breach: "SLA breached",
  escalated: "Escalated",
  citizen_escalation: "Citizen requested escalation",
  assign_io: "New IO assigned",
  gaming_alert: "Anti-gaming alert",
  citizen_reminder: "Reminder sent to citizen",
  auto_close: "Auto-closed",
  info_provided: "Citizen replied",
  bank_hold_update: "Bank hold update",
  feedback: "Citizen feedback",
  low_rating_review: "Low rating: review",
  ...ACTION_LABEL,
};
