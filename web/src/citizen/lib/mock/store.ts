// In-browser mock of the complaint back end, including a client-side copy of
// the SLA escalation engine so the tracker demo works with no server.
// Rules implemented (PRD "Escalation engine > Rules"): 4 warnings at 50%/80%,
// 5 escalate on breach, 6 citizen-triggered escalation once per level,
// 3 paused clock while waiting on the citizen.

import type { CaseEvent, Complaint, Level, NewComplaintInput, Notification } from "../types";
import { DEFAULT_DEMO, LADDER, isGoldenHour, realMs, slaMinutes, type DemoSettings } from "../sla";

const KEY = "cs_complaints_v1";
const NKEY = "cs_notifications_v1";
const DKEY = "cs_demo_v1";

const uid = () => Math.random().toString(36).slice(2, 10);
const iso = (t: number) => new Date(t).toISOString();

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function getDemo(): DemoSettings {
  return read(DKEY, DEFAULT_DEMO);
}
export function setDemo(d: DemoSettings) {
  write(DKEY, d);
}

function all(): Complaint[] {
  return read<Complaint[]>(KEY, []);
}
function saveAll(list: Complaint[]) {
  write(KEY, list);
}

export function getNotifications(ack?: string): Notification[] {
  const n = read<Notification[]>(NKEY, []);
  return (ack ? n.filter((x) => x.ack_no === ack) : n).sort((a, b) => b.at.localeCompare(a.at));
}
function notify(ack: string, text: string, at = Date.now()) {
  const n = read<Notification[]>(NKEY, []);
  n.push({ id: uid(), at: iso(at), channel: "sms", ack_no: ack, text });
  write(NKEY, n.slice(-200));
}

function stationFor(district: string) {
  return {
    0: `Investigating Officer, Cyber Cell ${district}`,
    1: `SHO, Cyber Police Station ${district}`,
    2: `DCP / SP Cyber, ${district}`,
    3: "State Nodal Officer (Cyber)",
    4: "I4C, Ministry of Home Affairs",
  } as Record<Level, string>;
}

function ownerLabel(c: Complaint, level: Level) {
  return stationFor(c.citizen.district)[level];
}

function newAck(): string {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `3${ymd}${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
}

function setSla(c: Complaint, from: number, demo: DemoSettings) {
  const mins = slaMinutes(c.level, c.golden_hour);
  c.sla_started_at = iso(from);
  c.sla_due_at = mins === null ? iso(from + 10 * 365 * 864e5) : iso(from + realMs(mins, demo));
}

function push(c: Complaint, e: Omit<CaseEvent, "id">) {
  c.events.push({ id: uid(), ...e });
}

export function createComplaintMock(input: NewComplaintInput): Complaint {
  const demo = getDemo();
  const now = Date.now();
  const golden = isGoldenHour(input.txn_time, input.amount_lost);
  const c: Complaint = {
    ack_no: newAck(),
    created_at: iso(now),
    story: input.story,
    language: input.language,
    category: input.category,
    subcategory: input.subcategory,
    ai_confidence: input.ai_confidence,
    amount_lost: input.amount_lost,
    txn_time: input.txn_time,
    golden_hour: golden,
    status: "assigned",
    level: 0,
    owner: "",
    sla_due_at: "",
    sla_started_at: "",
    paused: false,
    citizen: input.citizen,
    suspect: input.suspect,
    evidence: input.evidence,
    events: [],
    bank_hold: null,
    callback_requested: false,
    citizen_escalations: [],
  };
  c.owner = ownerLabel(c, 0);
  setSla(c, now, demo);

  push(c, { at: iso(now), actor: "You", action_code: "submitted", note: `Complaint filed: ${input.subcategory}` });
  push(c, {
    at: iso(now + 1000),
    actor: "Auto-routing",
    action_code: "assigned",
    note: `Assigned to ${c.owner}${golden ? " (Golden Hour priority queue)" : ""}`,
    to_level: 0,
  });

  if (golden) {
    c.bank_hold = {
      status: "sent",
      bank: input.bank || "Your bank",
      amount: input.amount_lost,
      utr: input.utr,
      suspect: input.suspect.find((s) => s.type === "upi" || s.type === "account")?.value ?? "",
      updated_at: iso(now + 2000),
    };
    push(c, {
      at: iso(now + 2000),
      actor: "Golden Hour system",
      action_code: "bank_hold_requested",
      note: `Hold request for Rs ${input.amount_lost.toLocaleString("en-IN")} sent to the fraud team at ${c.bank_hold.bank}`,
    });
  }

  notify(c.ack_no, `CyberSuraksha: Complaint ${c.ack_no} registered and assigned to ${c.owner}. Track at cybersuraksha.gov.in/track`, now);
  if (golden)
    notify(c.ack_no, `CyberSuraksha: Bank hold request sent for Rs ${input.amount_lost.toLocaleString("en-IN")}. Keep your phone on. 1930 may call you.`, now + 2000);

  const list = all();
  list.push(c);
  saveAll(list);
  return c;
}

/** Runs the escalation engine and bank-hold simulation for one complaint. */
function tick(c: Complaint, demo: DemoSettings): boolean {
  let changed = false;
  const now = Date.now();

  // Simulated bank side (the real flow is driven by the bank console, B4).
  if (c.bank_hold && c.bank_hold.status !== "on_hold" && c.bank_hold.status !== "rejected") {
    const sentAt = new Date(c.created_at).getTime();
    const recvAfter = demo.enabled ? 6_000 : 2 * 60_000;
    const holdAfter = demo.enabled ? 14_000 : 8 * 60_000;
    if (c.bank_hold.status === "sent" && now - sentAt > recvAfter) {
      c.bank_hold.status = "received";
      c.bank_hold.updated_at = iso(sentAt + recvAfter);
      push(c, { at: c.bank_hold.updated_at, actor: `${c.bank_hold.bank} fraud team`, action_code: "bank_hold_requested", note: "Bank received the hold request" });
      changed = true;
    }
    if (c.bank_hold.status === "received" && now - sentAt > holdAfter) {
      c.bank_hold.status = "on_hold";
      c.bank_hold.updated_at = iso(sentAt + holdAfter);
      push(c, {
        at: c.bank_hold.updated_at,
        actor: `${c.bank_hold.bank} fraud team`,
        action_code: "bank_hold_placed",
        note: `Rs ${c.bank_hold.amount.toLocaleString("en-IN")} marked ON HOLD in the suspect account`,
      });
      notify(c.ack_no, `CyberSuraksha: Good news. Rs ${c.bank_hold.amount.toLocaleString("en-IN")} has been put on hold by the bank for complaint ${c.ack_no}.`, sentAt + holdAfter);
      changed = true;
    }
  }

  if (c.status === "closed" || c.paused) return changed;

  // Escalate as many levels as have breached (a tab left closed can skip several).
  let guard = 0;
  while (c.level < 4 && now > new Date(c.sla_due_at).getTime() && guard++ < 5) {
    const due = new Date(c.sla_due_at).getTime();
    const from = c.level;
    const to = (c.level + 1) as Level;
    const hours = (slaMinutes(from, c.golden_hour) ?? 0) / 60;
    c.level = to;
    c.owner = ownerLabel(c, to);
    push(c, {
      at: iso(due),
      actor: "SLA engine",
      action_code: "escalated",
      note: `No action by ${LADDER[from].owner} within ${hours >= 1 ? `${hours}h` : `${hours * 60} min`}. Escalated to ${c.owner}. Breach recorded against the previous owner.`,
      from_level: from,
      to_level: to,
    });
    notify(c.ack_no, `CyberSuraksha: Your complaint ${c.ack_no} has been escalated to ${LADDER[to].owner} due to no action in ${hours >= 1 ? `${hours} hours` : `${hours * 60} minutes`}.`, due);
    setSla(c, due, demo);
    changed = true;
  }

  // Warnings at 50% and 80% of the current SLA (rule 4).
  if (c.level < 4) {
    const start = new Date(c.sla_started_at).getTime();
    const due = new Date(c.sla_due_at).getTime();
    const frac = (now - start) / (due - start);
    for (const pct of [50, 80]) {
      const tag = `L${c.level}-${pct}`;
      if (frac >= pct / 100 && !c.events.some((e) => e.action_code === "sla_warning" && e.note.includes(`[${tag}]`))) {
        push(c, {
          at: iso(start + (due - start) * (pct / 100)),
          actor: "SLA engine",
          action_code: "sla_warning",
          note: `${pct}% of the response time used. Reminder sent to ${LADDER[c.level].owner}${pct === 80 && c.level < 3 ? ` and ${LADDER[c.level + 1].owner} copied` : ""} [${tag}]`,
        });
        changed = true;
      }
    }
  }
  return changed;
}

export function getComplaintMock(ack: string): Complaint | null {
  const list = all();
  const c = list.find((x) => x.ack_no === ack.trim());
  if (!c) return null;
  if (tick(c, getDemo())) saveAll(list);
  return c;
}

export function listComplaintsMock(phone?: string): Complaint[] {
  const list = all();
  const demo = getDemo();
  let changed = false;
  for (const c of list) changed = tick(c, demo) || changed;
  if (changed) saveAll(list);
  return (phone ? list.filter((c) => c.citizen.phone === phone) : list).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** `code` maps to the i18n keys esc_closed / esc_top / esc_already / esc_wait. */
export type EscalationBlock = "" | "closed" | "top" | "already" | "wait";

export function canCitizenEscalate(c: Complaint): { ok: boolean; reason: string; code: EscalationBlock } {
  if (c.status === "closed") return { ok: false, code: "closed", reason: "This complaint is closed." };
  if (c.level >= 3) return { ok: false, code: "top", reason: "Your complaint is already with the state or national level." };
  if (c.citizen_escalations.includes(c.level)) return { ok: false, code: "already", reason: "You have already requested escalation at this level." };
  const lastAction = [...c.events].reverse().find((e) => ["acknowledged", "action_taken", "bank_hold_placed"].includes(e.action_code));
  const since = Date.now() - new Date(lastAction?.at ?? c.created_at).getTime();
  const breached = c.events.some((e) => e.action_code === "escalated");
  const demo = getDemo();
  const sevenDays = demo.enabled ? realMs(7 * 24 * 60, demo) : 7 * 864e5;
  if (breached || since > sevenDays) return { ok: true, code: "", reason: "" };
  return { ok: false, code: "wait", reason: "Available after a missed deadline, or after 7 days with no visible progress." };
}

export function requestEscalationMock(ack: string, reason: string): Complaint {
  const list = all();
  const c = list.find((x) => x.ack_no === ack);
  if (!c) throw new Error("Complaint not found");
  const check = canCitizenEscalate(c);
  if (!check.ok) throw new Error(check.reason);
  const demo = getDemo();
  const from = c.level;
  const to = (c.level + 1) as Level;
  c.citizen_escalations.push(from);
  c.level = to;
  c.owner = ownerLabel(c, to);
  push(c, { at: iso(Date.now()), actor: "You", action_code: "citizen_escalation", note: `You requested escalation: "${reason}". Moved to ${c.owner}.`, from_level: from, to_level: to });
  notify(c.ack_no, `CyberSuraksha: At your request, complaint ${c.ack_no} has been escalated to ${LADDER[to].owner}.`);
  setSla(c, Date.now(), demo);
  saveAll(list);
  return c;
}

export function requestCallbackMock(ack: string): Complaint {
  const list = all();
  const c = list.find((x) => x.ack_no === ack);
  if (!c) throw new Error("Complaint not found");
  if (!c.callback_requested) {
    c.callback_requested = true;
    push(c, { at: iso(Date.now()), actor: "You", action_code: "info_requested", note: "Call-back requested from the 1930 helpline. Expected within 15 minutes." });
    notify(c.ack_no, `CyberSuraksha: 1930 call-back booked for complaint ${c.ack_no}. Keep your phone switched on.`);
    saveAll(list);
  }
  return c;
}

/** Seeds an older case so the tracker has something to show before the first filing. */
export function seedDemoCase(): Complaint {
  const now = Date.now();
  return createComplaintMock({
    story: "Someone called saying they are from SBI and my KYC will expire today. They sent a link and asked for the OTP. Rs 40,000 was debited from my account through UPI.",
    language: "en",
    category: "Online Financial Fraud",
    subcategory: "Fraud Call / Vishing (fake KYC, fake bank call)",
    ai_confidence: 0.91,
    amount_lost: 40000,
    txn_time: iso(now - 35 * 60_000),
    bank: "State Bank of India",
    utr: "433812765409",
    suspect: [
      { type: "upi", value: "kyc.update.sbi@okaxis" },
      { type: "phone", value: "9876501234" },
      { type: "url", value: "sbi-kyc-update.xyz" },
    ],
    evidence: [],
    citizen: { name: "Ramesh Patil", phone: "9822012345", state: "Maharashtra", district: "Nashik" },
  });
}

export function resetMock() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(NKEY);
    localStorage.removeItem("cs_reported_suspects");
  } catch {
    /* ignore */
  }
}
