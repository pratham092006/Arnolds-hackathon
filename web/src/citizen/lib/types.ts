// Shared types for the citizen PWA. These mirror the PRD's core data model
// (complaints, evidence, entities, case_events, suspects, sla_policies) so the
// mock layer can be swapped for the FastAPI back end without UI changes.

export type EntityType = "upi" | "phone" | "url" | "account" | "txn_id" | "email" | "amount";

export interface Entity {
  type: EntityType;
  value: string;
}

export interface Classification {
  category: string;
  subcategory: string;
  confidence: number; // 0..1
  reasons: string[];
}

export interface ExtractedEvidence {
  amount: number | null;
  utr: string | null;
  payer_vpa: string | null;
  payee_vpa: string | null;
  timestamp: string | null;
  bank: string | null;
  entities: Entity[];
  raw_text: string;
}

export interface EvidenceFile {
  id: string;
  name: string;
  size: number;
  mime: string;
  sha256: string;
  uploaded_at: string;
  extracted: ExtractedEvidence | null;
  server_id?: number; // set once uploaded to the FastAPI back end
}

export type Level = 0 | 1 | 2 | 3 | 4;

export type Status =
  | "submitted"
  | "assigned"
  | "under_investigation"
  | "action_taken"
  | "closed";

export interface CaseEvent {
  id: string;
  at: string;
  actor: string; // role label shown to citizen, e.g. "Cyber Cell, Nashik Road"
  action_code:
    | "submitted"
    | "assigned"
    | "acknowledged"
    | "bank_hold_requested"
    | "bank_hold_placed"
    | "info_requested"
    | "escalated"
    | "citizen_escalation"
    | "action_taken"
    | "closed"
    | "sla_warning";
  note: string;
  from_level?: Level;
  to_level?: Level;
}

export interface BankHold {
  status: "not_requested" | "sent" | "received" | "on_hold" | "rejected";
  bank: string;
  amount: number;
  utr: string;
  suspect: string;
  updated_at: string;
}

export interface Complaint {
  ack_no: string;
  created_at: string;
  story: string;
  language: string;
  category: string;
  subcategory: string;
  ai_confidence: number;
  amount_lost: number;
  txn_time: string | null;
  golden_hour: boolean;
  status: Status;
  level: Level;
  owner: string;
  sla_due_at: string;
  sla_started_at: string;
  paused: boolean;
  citizen: { name: string; phone: string; state: string; district: string; pincode?: string };
  suspect: Entity[];
  evidence: EvidenceFile[];
  events: CaseEvent[];
  bank_hold: BankHold | null;
  callback_requested: boolean;
  citizen_escalations: Level[]; // levels at which the citizen already pressed "Request escalation"
  // Set only when the data comes from the FastAPI back end.
  server_id?: number;
  server_can_escalate?: boolean;
  info_request?: string | null; // officer's question while the case waits on the citizen
}

export type Verdict = "safe" | "suspicious" | "reported";

export interface IdentifierCheck {
  entity: Entity;
  verdict: Verdict;
  reasons: string[];
  report_count: number;
}

export interface RedFlag {
  /** Exact words from the checked message. */
  quote: string;
  why: string;
}

export interface AiCheck {
  risk: "low" | "medium" | "high";
  scam_type: string;
  red_flags: RedFlag[];
  /** In the language the user wrote in. */
  explanation: string;
  /** Backend that answered: a local model name such as "gemma3:12b", "claude" or "cache". */
  model: string;
}

export interface ScamCheckResult {
  verdict: Verdict;
  summary: string;
  checks: IdentifierCheck[];
  message_signals: string[];
  /** null when no AI backend was reachable. */
  ai: AiCheck | null;
}

export interface Notification {
  id: string;
  at: string;
  channel: "sms" | "whatsapp" | "email";
  ack_no: string;
  text: string;
}

export interface NewComplaintInput {
  story: string;
  language: string;
  category: string;
  subcategory: string;
  ai_confidence: number;
  amount_lost: number;
  txn_time: string | null;
  bank: string;
  utr: string;
  suspect: Entity[];
  evidence: EvidenceFile[];
  citizen: { name: string; phone: string; state: string; district: string; pincode?: string };
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
