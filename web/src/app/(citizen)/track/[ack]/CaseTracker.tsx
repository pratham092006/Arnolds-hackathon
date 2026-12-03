"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  AlertTriangle, ArrowUpCircle, Bell, Building2, CheckCircle2, Circle, Copy, Fingerprint, Landmark,
  Lightbulb, Loader2, MessageSquare, Phone, PhoneCall, ShieldCheck, Siren, Timer,
} from "lucide-react";
import { canCitizenEscalate, getComplaint, getNotifications, requestCallback, requestEscalation, USING_MOCK } from "@/citizen/lib/api";
import { formatDuration, LADDER } from "@/citizen/lib/sla";
import { PREVENTION_TIPS } from "@/citizen/lib/categories";
import { ENTITY_LABEL } from "@/citizen/components/EntityEditor";
import type { CaseEvent, Complaint, Notification, Status } from "@/citizen/lib/types";

const STAGES: { key: Status; label: string }[] = [
  { key: "submitted", label: "Submitted" },
  { key: "assigned", label: "Assigned" },
  { key: "under_investigation", label: "Under investigation" },
  { key: "action_taken", label: "Action taken" },
  { key: "closed", label: "Closed" },
];

const SAFETY = [
  "Block your debit/credit card in your bank app or by calling the bank",
  "Change your UPI PIN and net-banking password",
  "Uninstall any app the caller asked you to install (AnyDesk, TeamViewer, APKs)",
  "Report a lost or misused SIM, and check connections in your name, on Sanchar Saathi",
  "Keep your phone switched on: 1930 or the bank may call you",
  "Don't delete SMS, call logs or chats. They are evidence.",
];

function eventIcon(e: CaseEvent) {
  switch (e.action_code) {
    case "escalated":
    case "citizen_escalation":
      return <ArrowUpCircle size={16} className="text-red-600" />;
    case "sla_warning":
      return <AlertTriangle size={16} className="text-saffron-600" />;
    case "bank_hold_requested":
    case "bank_hold_placed":
      return <Landmark size={16} className="text-indiagreen-600" />;
    case "info_requested":
      return <PhoneCall size={16} className="text-navy-600" />;
    default:
      return <CheckCircle2 size={16} className="text-navy-600" />;
  }
}

export function CaseTracker() {
  const { ack } = useParams<{ ack: string }>();
  const isNew = useSearchParams().get("new") === "1";
  const [c, setC] = useState<Complaint | null | undefined>(undefined);
  const [notes, setNotes] = useState<Notification[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [escOpen, setEscOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [checked, setChecked] = useState<boolean[]>(() => SAFETY.map(() => false));

  const refresh = useCallback(async () => {
    const x = await getComplaint(ack);
    setC(x);
    if (x) setNotes(await getNotifications(x.ack_no));
  }, [ack]);

  // The mock runs the escalation engine on every read, so poll fast; the real API is polled gently.
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, USING_MOCK ? 1000 : 5000);
    return () => clearInterval(id);
  }, [refresh]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (c === undefined)
    return (
      <div className="grid place-items-center py-24 text-slate-500">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (c === null)
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-lg font-semibold">Complaint {ack} not found</p>
        <Link href="/track" className="mt-4 inline-block text-navy-700 underline">Try another number</Link>
      </div>
    );

  const start = new Date(c.sla_started_at).getTime();
  const due = new Date(c.sla_due_at).getTime();
  const left = due - now;
  const frac = Math.min(1, Math.max(0, (now - start) / (due - start)));
  const monitoring = c.level === 4;
  const stageIdx = STAGES.findIndex((s) => s.key === c.status);
  const escalations = c.events.filter((e) => e.action_code === "escalated" || e.action_code === "citizen_escalation");
  const esc = canCitizenEscalate(c);
  const tips = PREVENTION_TIPS[c.subcategory] ?? PREVENTION_TIPS.default;

  async function doEscalate() {
    if (reason.trim().length < 5) {
      setErr("Please give a short reason.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      setC(await requestEscalation(c!.ack_no, reason.trim()));
      setEscOpen(false);
      setReason("");
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not escalate");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10 space-y-6">
      {isNew && (
        <div className="card border-green-200 bg-green-50 p-4 sm:p-5 flex gap-3" role="status">
          <CheckCircle2 className="text-indiagreen-600 shrink-0" />
          <div>
            <p className="font-semibold text-green-900">Complaint registered</p>
            <p className="text-sm text-green-900">
              Save your acknowledgement number. We have also sent it by SMS. You can track your case here any time.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">Acknowledgement number</p>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold font-mono text-navy-900">{c.ack_no}</h1>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(c.ack_no);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="Copy acknowledgement number"
            >
              {copied ? <CheckCircle2 size={18} className="text-indiagreen-600" /> : <Copy size={18} />}
            </button>
          </div>
          <p className="text-slate-600 mt-1">
            {c.subcategory} · filed {new Date(c.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        {c.golden_hour && (
          <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-red-600 text-white px-3 py-1.5 text-sm font-semibold">
            <Siren size={16} /> Golden Hour priority
          </span>
        )}
      </div>

      {/* Stage stepper (D1) */}
      <ol className="card p-4 grid grid-cols-5 gap-1" aria-label="Complaint progress">
        {STAGES.map((s, i) => {
          const done = i <= stageIdx;
          return (
            <li key={s.key} className="flex flex-col items-center text-center gap-1.5" aria-current={i === stageIdx ? "step" : undefined}>
              <span className={`grid place-items-center h-8 w-8 rounded-full ${done ? "bg-navy-700 text-white" : "bg-slate-100 text-slate-400"}`}>
                {done ? <CheckCircle2 size={16} /> : <Circle size={14} />}
              </span>
              <span className={`text-[11px] sm:text-xs leading-tight ${done ? "text-navy-900 font-medium" : "text-slate-400"}`}>{s.label}</span>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3 space-y-6">
          {/* Owner + SLA countdown (D2) */}
          <section className={`card p-5 ${!monitoring && frac >= 0.8 ? "border-red-300" : ""}`} aria-labelledby="owner-h">
            <div className="flex items-start gap-3">
              <span className="grid place-items-center h-11 w-11 rounded-xl bg-navy-50 text-navy-700 shrink-0">
                <Building2 size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-slate-500">Currently with ({LADDER[c.level].short})</p>
                <h2 id="owner-h" className="text-lg font-semibold text-navy-900">{c.owner}</h2>
              </div>
            </div>
            {monitoring ? (
              <p className="mt-4 text-sm text-slate-600">Your case is under national monitoring by I4C and counts on the public transparency dashboard.</p>
            ) : (
              <div className="mt-4">
                <div className="flex items-end justify-between">
                  <p className="text-sm text-slate-600 flex items-center gap-1.5">
                    <Timer size={16} /> Time left to take action
                  </p>
                  <p className={`text-2xl font-bold tabular-nums ${frac >= 0.8 ? "text-red-600" : frac >= 0.5 ? "text-saffron-600" : "text-navy-900"}`} aria-live="off">
                    {left > 0 ? formatDuration(left) : "Escalating…"}
                  </p>
                </div>
                <div className="mt-2 h-3 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={Math.round(frac * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Response time used">
                  <div className={`h-full transition-all ${frac >= 0.8 ? "bg-red-500" : frac >= 0.5 ? "bg-saffron-500" : "bg-navy-600"}`} style={{ width: `${frac * 100}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  If there is no action by {new Date(due).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium" })}, {LADDER[c.level].onBreach.toLowerCase()} automatically.
                </p>
              </div>
            )}

            {/* Escalation ladder */}
            <ol className="mt-5 flex items-stretch gap-1" aria-label="Escalation ladder">
              {LADDER.map((l) => {
                const state = l.level < c.level ? "past" : l.level === c.level ? "now" : "next";
                return (
                  <li
                    key={l.level}
                    className={`flex-1 rounded-lg px-1.5 py-2 text-center text-[10px] sm:text-xs leading-tight ${
                      state === "now" ? "bg-navy-700 text-white font-semibold" : state === "past" ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-400"
                    }`}
                    title={l.owner}
                  >
                    <span className="block font-bold">{l.short}</span>
                    {l.owner.replace("Station ", "").replace(", Ministry of Home Affairs", "").split(" (")[0]}
                  </li>
                );
              })}
            </ol>

            {/* Citizen escalation (D5) */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              {!escOpen ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <button
                    onClick={() => setEscOpen(true)}
                    disabled={!esc.ok}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-red-600 text-red-700 px-4 py-2 font-semibold hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ArrowUpCircle size={18} /> Request escalation
                  </button>
                  {!esc.ok && <p className="text-xs text-slate-500">{esc.reason}</p>}
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-sm font-medium" htmlFor="esc-reason">
                    Why do you want to escalate to {LADDER[Math.min(4, c.level + 1)].owner}?
                  </label>
                  <textarea
                    id="esc-reason"
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. No one has contacted me and the scammer is still calling"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                  {err && <p className="text-sm text-red-700">{err}</p>}
                  <div className="flex gap-2">
                    <button onClick={doEscalate} disabled={busy} className="rounded-xl bg-red-600 text-white px-4 py-2 font-semibold hover:bg-red-700">
                      {busy ? "Escalating…" : "Escalate now"}
                    </button>
                    <button onClick={() => setEscOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2">
                      Cancel
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">You can do this once per level.</p>
                </div>
              )}
            </div>
          </section>

          {/* Golden Hour actions (B2, B3) */}
          {c.golden_hour && (
            <section className="card p-5 border-red-200" aria-labelledby="gh-h">
              <h2 id="gh-h" className="font-semibold text-red-700 flex items-center gap-2">
                <Siren size={18} /> Golden Hour actions
              </h2>
              {c.bank_hold && (
                <div className="mt-4">
                  <p className="text-sm text-slate-600">
                    Bank hold request · ₹{c.bank_hold.amount.toLocaleString("en-IN")} · {c.bank_hold.bank}
                    {c.bank_hold.utr && <> · UTR <span className="font-mono">{c.bank_hold.utr}</span></>}
                  </p>
                  <ol className="mt-3 grid grid-cols-3 gap-2">
                    {(["sent", "received", "on_hold"] as const).map((s, i) => {
                      const order = ["sent", "received", "on_hold"].indexOf(c.bank_hold!.status);
                      const done = i <= order;
                      return (
                        <li key={s} className={`rounded-xl p-3 text-center text-sm ${done ? (s === "on_hold" ? "bg-indiagreen-500 text-white font-semibold" : "bg-green-50 text-green-800") : "bg-slate-50 text-slate-400"}`}>
                          {done ? <CheckCircle2 size={16} className="mx-auto mb-1" /> : <Loader2 size={16} className={`mx-auto mb-1 ${i === order + 1 ? "animate-spin" : ""}`} />}
                          {s === "sent" ? "Sent to bank" : s === "received" ? "Bank received" : "Amount on hold"}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              <div className="mt-4 flex flex-col sm:flex-row gap-2">
                <a href="tel:1930" className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 text-white px-4 py-3 font-semibold hover:bg-red-700">
                  <Phone size={18} /> Call 1930
                </a>
                <button
                  onClick={async () => setC(await requestCallback(c.ack_no))}
                  disabled={c.callback_requested}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-red-300 text-red-700 px-4 py-3 font-semibold hover:bg-red-50 disabled:opacity-60"
                >
                  <PhoneCall size={18} /> {c.callback_requested ? "Call-back booked" : "Line busy? Request call-back"}
                </button>
              </div>
            </section>
          )}

          {/* Timeline + escalation history (D1, D3) */}
          <section className="card p-5" aria-labelledby="tl-h">
            <h2 id="tl-h" className="font-semibold text-navy-900">Timeline</h2>
            {escalations.length > 0 && (
              <p className="mt-1 text-sm text-red-700">
                Escalated {escalations.length} time{escalations.length > 1 ? "s" : ""}. Every missed deadline is recorded against the officer and station.
              </p>
            )}
            <ol className="mt-4 relative border-l-2 border-slate-200 ml-2 space-y-4">
              {[...c.events].reverse().map((e) => (
                <li key={e.id} className="ml-5">
                  <span className="absolute -left-[11px] grid place-items-center h-5 w-5 rounded-full bg-white">{eventIcon(e)}</span>
                  <p className={`text-sm ${e.action_code === "escalated" || e.action_code === "citizen_escalation" ? "font-semibold text-red-800" : "text-slate-800"}`}>
                    {e.note.replace(/ \[L\d-\d+\]$/, "")}
                  </p>
                  <p className="text-xs text-slate-500">
                    {e.actor} · {new Date(e.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium" })}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="lg:col-span-2 space-y-6">
          {/* Notifications inbox (D4, simulated) */}
          <section className="card p-5" aria-labelledby="sms-h">
            <h2 id="sms-h" className="font-semibold text-navy-900 flex items-center gap-2">
              <Bell size={18} /> SMS updates
            </h2>
            <ul className="mt-3 space-y-2 max-h-72 overflow-auto">
              {notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="flex items-center gap-1 text-xs text-slate-500 mb-1">
                    <MessageSquare size={12} /> {n.channel.toUpperCase()} · {new Date(n.at).toLocaleTimeString("en-IN")}
                  </p>
                  {n.text}
                </li>
              ))}
              {notes.length === 0 && <li className="text-sm text-slate-500">No messages yet.</li>}
            </ul>
          </section>

          {/* Safety checklist (B5) */}
          {c.amount_lost > 0 && (
            <section className="card p-5" aria-labelledby="safe-h">
              <h2 id="safe-h" className="font-semibold text-navy-900 flex items-center gap-2">
                <ShieldCheck size={18} /> Do these now
              </h2>
              <ul className="mt-3 space-y-2">
                {SAFETY.map((s, i) => (
                  <li key={s}>
                    <label className="flex items-start gap-2 text-sm cursor-pointer">
                      <input type="checkbox" className="mt-0.5" checked={checked[i]} onChange={() => setChecked((p) => p.map((v, j) => (j === i ? !v : v)))} />
                      <span className={checked[i] ? "line-through text-slate-400" : ""}>
                        {s.includes("Sanchar Saathi") ? (
                          <>
                            Report a lost or misused SIM, and check connections in your name, on{" "}
                            <a href="https://sancharsaathi.gov.in" target="_blank" rel="noreferrer" className="text-navy-700 underline">Sanchar Saathi</a>
                          </>
                        ) : (
                          s
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Case details + evidence manifest */}
          <section className="card p-5" aria-labelledby="det-h">
            <h2 id="det-h" className="font-semibold text-navy-900">Your complaint</h2>
            <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap">{c.story}</p>
            {c.suspect.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {c.suspect.map((s, i) => (
                  <li key={i} className="text-xs rounded-full bg-red-50 text-red-800 px-2 py-0.5">
                    {ENTITY_LABEL[s.type]}: <span className="font-mono">{s.value}</span>
                  </li>
                ))}
              </ul>
            )}
            {c.evidence.length > 0 && (
              <div className="mt-4">
                <p className="text-xs uppercase tracking-wide text-slate-500">Evidence manifest</p>
                <ul className="mt-2 space-y-1.5">
                  {c.evidence.map((f) => (
                    <li key={f.id} className="text-xs">
                      <p className="font-medium truncate">{f.name}</p>
                      <p className="flex items-center gap-1 text-slate-500 font-mono break-all">
                        <Fingerprint size={12} className="shrink-0" /> {f.sha256}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Prevention tips matched to crime type */}
          <section className="card p-5 bg-saffron-50 border-saffron-100" aria-labelledby="tip-h">
            <h2 id="tip-h" className="font-semibold text-navy-900 flex items-center gap-2">
              <Lightbulb size={18} className="text-saffron-600" /> Stay safe from this scam
            </h2>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
              {tips.map((t) => (
                <li key={t}>• {t}</li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
