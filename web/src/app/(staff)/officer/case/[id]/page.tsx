"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, FastForward, FileText, RefreshCw, ShieldAlert, UserRoundCog } from "lucide-react";
import {
  ACTION_LABEL, EVENT_LABEL, STATUS_LABEL, SUPERVISOR_ROLES, actionsFor, api, inr, openEvidence, utc,
  type EvidenceItem, type OfficerCase, type Officer,
} from "@/officer/lib/api";
import { ErrorNote, GoldenTag, LevelTag, SlaClock, usePoll, useStaff } from "@/officer/components/Staff";
import { ReportCard } from "@/officer/ReportCard";

/**
 * E2: case view. Every GET of a case is written to the audit log as a "view" (E5), so this
 * page loads once and after each action, and never polls.
 */
export default function CasePage() {
  const { id } = useParams<{ id: string }>();
  return <CaseDetails key={id} caseId={Number(id)} />;
}

function CaseDetails({ caseId }: { caseId: number }) {
  const { persona } = useStaff();
  const { data, error, refresh: load, setData, setError } = usePoll<{
    c: OfficerCase; evidence: EvidenceItem[];
  }>(async () => {
    const [c, evidence] = await Promise.all([
      api.case(persona.id, caseId), api.evidence(persona.id, caseId),
    ]);
    return { c, evidence };
  }, 0, [persona.id, caseId]);
  const c = data?.c ?? null;
  const evidence = data?.evidence ?? [];
  const setC = (c: OfficerCase) => setData((previous) => previous ? { ...previous, c } : null);

  if (!c) {
    return (
      <div className="space-y-3">
        <BackLink />
        {error ? <ErrorNote error={`${error}. This persona may not have access to the case.`} /> : <p className="text-sm text-slate-500">Loading…</p>}
      </div>
    );
  }

  const closed = c.status === "closed";
  const isSupervisor = SUPERVISOR_ROLES.includes(persona.role);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <BackLink />
        <button onClick={load} className="inline-flex items-center gap-1 text-sm text-navy-600 hover:underline">
          <RefreshCw size={14} aria-hidden /> Refresh
        </button>
      </div>

      <header className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <LevelTag level={c.level} />
          <h1 className="font-mono text-xl font-bold text-navy-900">{c.ack_no}</h1>
          {c.golden_hour && <GoldenTag />}
          <span className="rounded-full bg-navy-50 px-2 py-0.5 text-xs font-medium text-navy-700">{STATUS_LABEL[c.status] ?? c.status}</span>
          <span className="ml-auto"><SlaClock sla={c.sla} closed={closed} /></span>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          With <strong>{c.owner_label}</strong>{c.owner_name ? ` (${c.owner_name})` : ""} · filed by {c.citizen_name} ({c.citizen_phone_masked ?? "no phone"})
          {c.contributors.length > 0 && <> · earlier owners: {c.contributors.map((u) => u.name).join(", ")}</>}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section title="AI summary">
            <p className="text-sm">
              <strong>{c.subcategory_label}</strong> <span className="text-slate-500">({c.category_label}, {Math.round(c.ai_confidence * 100)}% confidence)</span>
            </p>
            {c.ai_summary && <p className="mt-2 text-sm">{c.ai_summary}</p>}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-navy-600">Citizen&apos;s own words</summary>
              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{c.narrative}</p>
            </details>
          </Section>

          <Section title="Money and suspect identifiers">
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <Field label="Amount lost" value={c.amount_lost ? inr(c.amount_lost) : "None"} />
              <Field label="Transaction time" value={c.transaction_at ? utc(c.transaction_at).toLocaleString("en-IN") : "Not given"} />
              <Field label="Bank hold" value={c.bank_hold ? `${c.bank_hold.victim_bank}: ${c.bank_hold.status.replace("_", " ")}` : "Not requested"} />
            </dl>
            <ul className="mt-3 flex flex-wrap gap-2">
              {c.entities.map((e) => (
                <li key={`${e.type}:${e.value}`} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs">
                  <span className="mr-1 font-sans font-semibold uppercase text-slate-500">{e.type.replace("_", " ")}</span>{e.value}
                </li>
              ))}
              {c.entities.length === 0 && <li className="text-sm text-slate-500">None extracted.</li>}
            </ul>
          </Section>

          <Section title={`Evidence manifest (${evidence.length})`}>
            {evidence.length === 0 ? (
              <p className="text-sm text-slate-500">No files uploaded.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {evidence.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center gap-3 py-2">
                    <FileText size={16} className="text-slate-400" aria-hidden />
                    <span className="font-medium">{ev.file_name ?? `evidence-${ev.id}`}</span>
                    <span className="text-xs text-slate-500">{ev.size_bytes ? `${Math.ceil(ev.size_bytes / 1024)} KB · ` : ""}{utc(ev.uploaded_at).toLocaleString("en-IN")}</span>
                    <code className="text-xs text-slate-500" title={ev.sha256}>SHA-256 {ev.sha256.slice(0, 16)}…</code>
                    <button onClick={() => openEvidence(persona.id, ev.id, ev.file_name).catch((e) => setError(e.message))}
                      className="ml-auto rounded-lg border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">
                      Open (hash re-checked)
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {!!c.escalation_reports?.length && <Section title={`Missed-deadline reports (${c.escalation_reports.length})`}>
            <p className="mb-3 text-sm text-slate-600">Filed automatically on escalation. Reports cannot be edited or deleted.</p>
            <div className="space-y-3">
              {[...c.escalation_reports].reverse().map((report) => <ReportCard key={report.id} r={report} />)}
            </div>
          </Section>}

          <Section title="Timeline and audit log">
            <ol className="space-y-2 text-sm">
              {[...c.events].reverse().map((e) => {
                const esc = ["escalated", "citizen_escalation", "sla_breach", "assign_io"].includes(e.action_code);
                return (
                  <li key={e.id} className={`rounded-lg border px-3 py-2 ${esc ? "border-red-200 bg-red-50" : e.action_code === "view" ? "border-transparent text-slate-500" : "border-slate-200"}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{EVENT_LABEL[e.action_code] ?? e.action_code}</strong>
                      {e.from_level != null && e.to_level != null && e.from_level !== e.to_level && <span className="text-xs">L{e.from_level} → L{e.to_level}</span>}
                      <span className="text-xs text-slate-500">{e.actor_role ? e.actor_role.replace("_", " ") : "system"} · {utc(e.created_at).toLocaleString("en-IN")}</span>
                    </div>
                    {e.note && <p className="mt-0.5">{e.note}</p>}
                  </li>
                );
              })}
            </ol>
          </Section>
        </div>

        <aside className="space-y-5">
          <ErrorNote error={error} />
          {!closed && <ActionForm c={c} onDone={setC} onError={setError} />}
          {isSupervisor && !closed && <AssignForm c={c} onDone={setC} onError={setError} />}
          {persona.role === "i4c_admin" && !closed && c.level < 4 && (
            <FastForwardButton c={c} onDone={load} onError={setError} />
          )}
        </aside>
      </div>
    </div>
  );
}

/** Demo control (I4C admin): breach this case's SLA now instead of waiting out the clock. */
function FastForwardButton({ c, onDone, onError }: { c: OfficerCase; onDone: () => void; onError: (e: string | null) => void }) {
  const { persona } = useStaff();
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    onError(null);
    try {
      await api.fastForward(persona.id, c.ack_no);
      onDone();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-xl border border-saffron-500/40 bg-saffron-50 p-4">
      <h2 className="font-semibold text-navy-900">Demo: skip the wait</h2>
      <p className="mt-1 text-sm text-slate-700">Pulls the SLA deadline to now and runs the real breach: escalation, accountability report, notifications.</p>
      <button onClick={go} disabled={busy} className="mt-3 inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50">
        <FastForward size={14} aria-hidden /> {busy ? "Escalating…" : `Fast-forward SLA (L${c.level} → L${c.level + 1})`}
      </button>
    </section>
  );
}

function ActionForm({ c, onDone, onError }: { c: OfficerCase; onDone: (c: OfficerCase) => void; onError: (e: string | null) => void }) {
  const { persona } = useStaff();
  const options = actionsFor(c.status);
  const [action, setAction] = useState(options[0] ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!options.includes(action)) setAction(options[0] ?? "");
  }, [options, action]);

  if (c.status === "info_requested") {
    return <Section title="Take action"><p className="text-sm text-slate-600">Waiting on the citizen. The SLA clock is paused until they reply.</p></Section>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onDone(await api.act(persona.id, c.id, action, note));
      setNote("");
      onError(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Take action">
      <form onSubmit={submit} className="space-y-3 text-sm">
        <label className="block">
          <span className="font-medium">Action</span>
          <select value={action} onChange={(e) => setAction(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5">
            {options.map((a) => <option key={a} value={a}>{ACTION_LABEL[a]}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-medium">Note</span>
          <textarea required minLength={3} rows={3} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={action === "info_requested" ? "What do you need from the citizen?" : "What did you do?"}
            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5" />
        </label>
        <p className="flex gap-1 text-xs text-slate-500">
          <ShieldAlert size={14} className="shrink-0" aria-hidden />
          Only an action with a note resets the SLA clock. Viewing does not, and the same action twice in a row does not.
        </p>
        <button disabled={busy || note.trim().length < 3} className="w-full rounded-lg bg-navy-800 px-3 py-2 font-medium text-white hover:bg-navy-700 disabled:opacity-50">
          {busy ? "Saving…" : "Record action"}
        </button>
      </form>
    </Section>
  );
}

function AssignForm({ c, onDone, onError }: { c: OfficerCase; onDone: (c: OfficerCase) => void; onError: (e: string | null) => void }) {
  const { persona } = useStaff();
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [io, setIo] = useState<number | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.officers(persona.id).then(setOfficers).catch(() => setOfficers([]));
  }, [persona.id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (io === "") return;
    setBusy(true);
    try {
      onDone(await api.assign(persona.id, c.id, io, note));
      setNote("");
      onError(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Reassignment failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Assign a new IO" icon={<UserRoundCog size={16} aria-hidden />}>
      <form onSubmit={submit} className="space-y-3 text-sm">
        <p className="text-xs text-slate-500">The case returns to station level (L0) with a fresh deadline. Its escalation history stays.</p>
        <select required value={io} onChange={(e) => setIo(e.target.value ? Number(e.target.value) : "")} aria-label="Investigating officer"
          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5">
          <option value="">Choose an officer…</option>
          {officers.map((o) => (
            <option key={o.id} value={o.id}>{o.name} · {o.station_name} · {o.open_cases} open</option>
          ))}
        </select>
        <textarea required minLength={3} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Instructions for the new IO" aria-label="Note"
          className="w-full rounded-lg border border-slate-300 px-2 py-1.5" />
        <button disabled={busy || io === "" || note.trim().length < 3} className="w-full rounded-lg border border-navy-800 px-3 py-2 font-medium text-navy-800 hover:bg-navy-50 disabled:opacity-50">
          Assign
        </button>
      </form>
    </Section>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-navy-900">{icon}{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/officer" className="inline-flex items-center gap-1 text-sm text-navy-600 hover:underline">
      <ArrowLeft size={14} aria-hidden /> Back to queue
    </Link>
  );
}
