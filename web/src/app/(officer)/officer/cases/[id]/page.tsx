"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileText, Fingerprint, Landmark, Loader2, RefreshCw, Siren, UserPlus } from "lucide-react";
import {
  ACTIONS, API, call, EVENT_LABEL, getPersona, rupees, SUPERVISORS, utc,
  type Evidence, type OfficerCase, type OfficerOut,
} from "@/officer/api";
import { Countdown } from "@/officer/Countdown";
import { ReportCard } from "@/officer/ReportCard";
import { useOfficer } from "@/officer/Shell";

const ENTITY: Record<string, string> = { upi: "UPI ID", phone: "Phone", url: "Link", account: "Account", txn_id: "Transaction / UTR", email: "Email" };
const ACTOR: Record<string, string> = { citizen: "Citizen", io: "IO", sho: "SHO", sp: "SP", state_nodal: "State nodal", i4c_admin: "I4C", bank: "Bank" };

/** E2: full case view with the actions that drive the SLA engine. */
export default function CasePage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useOfficer();
  const [c, setC] = useState<OfficerCase | null>(null);
  const [at, setAt] = useState(0);
  const [ev, setEv] = useState<Evidence[]>([]);
  const [err, setErr] = useState("");
  const [action, setAction] = useState("acknowledge");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [ios, setIos] = useState<OfficerOut[]>([]);
  const [ioId, setIoId] = useState("");
  const [assignNote, setAssignNote] = useState("");

  const load = useCallback(async () => {
    try {
      const x = await call<OfficerCase>(`/officer/cases/${id}`);
      setC(x);
      setAt(Date.now());
      setErr("");
      call<Evidence[]>(`/officer/cases/${id}/evidence`).then(setEv).catch(() => setEv([]));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load, me?.id]);

  const isSupervisor = !!me && SUPERVISORS.includes(me.role);
  useEffect(() => {
    if (isSupervisor) call<OfficerOut[]>("/officer/officers").then(setIos).catch(() => setIos([]));
  }, [isSupervisor]);

  async function submit() {
    if (note.trim().length < 3) {
      setMsg("Write a short note (at least 3 characters). Actions without a note don't reset the clock.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const x = await call<OfficerCase>(`/officer/cases/${id}/actions`, { method: "POST", body: JSON.stringify({ action_code: action, note: note.trim() }) });
      setC(x);
      setAt(Date.now());
      setNote("");
      setMsg(`Done: ${ACTIONS.find((a) => a.code === action)?.label}. The citizen has been notified.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function assign() {
    if (!ioId || assignNote.trim().length < 3) {
      setMsg("Pick an officer and write a note.");
      return;
    }
    setBusy(true);
    try {
      const x = await call<OfficerCase>(`/officer/cases/${id}/assign`, { method: "POST", body: JSON.stringify({ io_id: Number(ioId), note: assignNote.trim() }) });
      setC(x);
      setAt(Date.now());
      setAssignNote("");
      setMsg("Reassigned. The case is back at L0 with a fresh deadline.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function openEvidence(e: Evidence) {
    const res = await fetch(`${API}/evidence/${e.id}/file`, { headers: { "X-Demo-User": String(getPersona()) } });
    if (!res.ok) return setMsg(res.status === 409 ? "Integrity check failed: the stored file does not match its SHA-256." : "Could not open the file.");
    window.open(URL.createObjectURL(await res.blob()), "_blank", "noopener");
  }

  if (err)
    return (
      <div className="mx-auto max-w-3xl p-8">
        <p className="rounded-lg bg-red-50 text-red-800 p-4">{err === "case not found" ? "This case is outside your jurisdiction or does not exist." : err}</p>
        <Link href="/officer" className="mt-4 inline-block underline">Back to queue</Link>
      </div>
    );
  if (!c) return <div className="grid place-items-center py-24 text-slate-600"><Loader2 className="animate-spin" /></div>;

  const mine = c.owner_id === me?.id;
  const visible = c.events.filter((e) => e.action_code !== "view");

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 space-y-5">
      <Link href="/officer" className="inline-flex items-center gap-1 text-sm text-navy-700 hover:underline"><ArrowLeft size={14} aria-hidden /> Queue</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-mono text-navy-900">{c.ack_no}</h1>
          <p className="text-slate-700">{c.subcategory_label} · {c.category_label} · AI confidence {Math.round(c.ai_confidence * 100)}%</p>
          <p className="text-sm text-slate-600">Filed {utc(c.created_at)?.toLocaleString("en-IN")} · status <b>{c.status.replace(/_/g, " ")}</b></p>
        </div>
        <div className="flex items-center gap-2">
          {c.golden_hour && <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 text-white px-3 py-1 text-sm font-semibold"><Siren size={14} aria-hidden /> Golden Hour</span>}
          <button onClick={load} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"><RefreshCw size={14} aria-hidden /> Refresh</button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5 grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-600">Owner</p>
              <p className="font-semibold text-navy-900">{c.owner_name ?? "Unassigned"}</p>
              <p className="text-sm text-slate-600">L{c.level} · {c.level_label}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-600">Time to act ({c.sla.phase})</p>
              <Countdown sla={c.sla} fetchedAt={at} className="text-2xl" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-600">Amount lost</p>
              <p className="text-2xl font-bold text-navy-900">{c.amount_lost ? rupees(c.amount_lost) : "—"}</p>
              {c.transaction_at && <p className="text-xs text-slate-600">at {utc(c.transaction_at)?.toLocaleString("en-IN")}</p>}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-navy-900">Citizen&apos;s account</h2>
            <p className="mt-1 text-sm text-slate-600">{c.citizen_name} · {c.citizen_phone_masked ?? "no phone"}</p>
            <p className="mt-3 whitespace-pre-wrap text-slate-800">{c.narrative}</p>
            {c.ai_summary && <p className="mt-3 rounded-lg bg-navy-50 p-3 text-sm text-navy-900"><b>AI summary:</b> {c.ai_summary}</p>}
            {c.entities.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {c.entities.map((e) => (
                  <li key={`${e.type}:${e.value}`} className="rounded-lg bg-slate-100 px-2.5 py-1 text-sm">
                    <span className="text-slate-600">{ENTITY[e.type] ?? e.type}:</span> <span className="font-mono">{e.value}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-navy-900 flex items-center gap-2"><Fingerprint size={18} aria-hidden /> Evidence</h2>
            {ev.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">No files uploaded.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {ev.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 rounded-lg border border-slate-100 p-3">
                    <FileText size={18} className="mt-0.5 text-slate-600" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <button onClick={() => openEvidence(e)} className="font-medium text-navy-700 hover:underline">{e.file_name ?? `evidence-${e.id}`}</button>
                      <p className="font-mono text-xs text-slate-600 break-all">SHA-256 {e.sha256}</p>
                      {e.ocr_text && <p className="mt-1 text-xs text-slate-700 line-clamp-2">OCR: {e.ocr_text}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {c.escalation_reports.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="reports-h">
              <h2 id="reports-h" className="font-semibold text-navy-900">Missed-deadline reports ({c.escalation_reports.length})</h2>
              <p className="text-sm text-slate-600">Filed automatically each time this case escalated. Permanent: they cannot be edited or deleted.</p>
              <div className="mt-3 space-y-3">
                {[...c.escalation_reports].reverse().map((r) => <ReportCard key={r.id} r={r} />)}
              </div>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-navy-900">Case history (append-only)</h2>
            <ol className="mt-3 space-y-3">
              {[...visible].reverse().map((e) => (
                <li key={e.id} className="text-sm border-l-2 border-slate-200 pl-3">
                  <p className={["escalated", "sla_breach", "citizen_escalation", "gaming_alert", "low_rating_review"].includes(e.action_code) ? "font-semibold text-red-800" : "text-slate-800"}>
                    {EVENT_LABEL[e.action_code] ?? e.action_code}
                    {e.to_level != null && e.from_level != null && e.to_level !== e.from_level && ` · L${e.from_level} → L${e.to_level}`}
                    {e.note && <span className="font-normal text-slate-700">: {e.note}</span>}
                  </p>
                  <p className="text-xs text-slate-600">{e.actor_role ? ACTOR[e.actor_role] ?? e.actor_role : "System"} · {utc(e.created_at)?.toLocaleString("en-IN")}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-xl border-2 border-navy-200 bg-white p-5">
            <h2 className="font-semibold text-navy-900">Take action</h2>
            {!mine && <p className="mt-1 text-sm text-amber-800">You are not the current owner ({c.owner_name}). The API decides if you may act.</p>}
            {c.status === "closed" ? (
              <p className="mt-2 text-sm text-slate-700">This case is closed.</p>
            ) : (
              <>
                <fieldset className="mt-3 grid grid-cols-2 gap-2">
                  <legend className="sr-only">Action</legend>
                  {ACTIONS.map((a) => (
                    <label key={a.code} title={a.hint} className={`cursor-pointer rounded-lg border px-2.5 py-2 text-sm ${action === a.code ? "border-navy-700 bg-navy-50 font-semibold text-navy-900" : "border-slate-200 hover:border-slate-400"}`}>
                      <input type="radio" name="action" value={a.code} checked={action === a.code} onChange={() => setAction(a.code)} className="sr-only" />
                      {a.label}
                    </label>
                  ))}
                </fieldset>
                <p className="mt-2 text-xs text-slate-600">{ACTIONS.find((a) => a.code === action)?.hint}</p>
                <label className="mt-3 block text-sm font-medium" htmlFor="note">Note (shown to the citizen)</label>
                <textarea id="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="What did you do or what do you need?" />
                <button onClick={submit} disabled={busy} className="mt-2 w-full rounded-lg bg-navy-700 hover:bg-navy-800 text-white py-2.5 font-semibold disabled:opacity-50">
                  {busy ? "Saving…" : "Submit action"}
                </button>
              </>
            )}
            {msg && <p className="mt-3 text-sm text-slate-800" role="status">{msg}</p>}
          </section>

          {c.bank_hold && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-navy-900 flex items-center gap-2"><Landmark size={18} aria-hidden /> Bank hold (simulated)</h2>
              <p className="mt-1 text-sm">{c.bank_hold.victim_bank} · {rupees(c.bank_hold.amount)}</p>
              <p className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.bank_hold.status === "on_hold" ? "bg-indiagreen-500 text-white" : c.bank_hold.status === "rejected" ? "bg-red-100 text-red-800" : "bg-slate-100 text-slate-800"}`}>
                {c.bank_hold.status.replace("_", " ")}
              </p>
            </section>
          )}

          {isSupervisor && c.status !== "closed" && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-navy-900 flex items-center gap-2"><UserPlus size={18} aria-hidden /> Assign a new IO</h2>
              <p className="mt-1 text-xs text-slate-600">De-escalation: the case returns to L0 with a fresh deadline. Least-loaded officers first.</p>
              <select value={ioId} onChange={(e) => setIoId(e.target.value)} aria-label="Investigating officer" className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">Choose an officer…</option>
                {ios.map((o) => (
                  <option key={o.id} value={o.id}>{o.name} · {o.station_name} · {o.open_cases} open</option>
                ))}
              </select>
              <input value={assignNote} onChange={(e) => setAssignNote(e.target.value)} placeholder="Instructions for the new IO" aria-label="Instructions" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={assign} disabled={busy} className="mt-2 w-full rounded-lg border border-navy-700 text-navy-800 py-2 font-semibold hover:bg-navy-50 disabled:opacity-50">Assign</button>
            </section>
          )}

          {c.contributors.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-navy-900">Previous owners</h2>
              <p className="text-xs text-slate-600">Kept on the case for accountability.</p>
              <ul className="mt-2 text-sm space-y-1">
                {c.contributors.map((u) => <li key={u.id}>{u.name} <span className="text-slate-600">({ACTOR[u.role] ?? u.role})</span></li>)}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
