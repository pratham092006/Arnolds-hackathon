"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, FastForward, Gauge, Play } from "lucide-react";
import { api, BASE, inr, STATUS_LABEL, ago, type DemoMode, type QueueItem, type QueueScope } from "@/officer/lib/api";
import { ErrorNote, GoldenTag, LevelTag, SlaClock, usePoll, useStaff } from "@/officer/components/Staff";

/**
 * E1: open cases in the officer's area (or only their own), own cases first, then Golden Hour,
 * then by SLA time left (sorted by the API). Anyone in the area can read a case; only the owner
 * and their seniors can act on it.
 */
export default function QueuePage() {
  const { persona } = useStaff();
  const [scope, setScope] = useState<QueueScope>("area");
  const { data, error } = usePoll<QueueItem[]>(() => api.queue(persona.id, scope), 3000, [persona.id, scope]);

  if (persona.role === "bank") {
    return (
      <p className="text-sm">
        Bank users work from the <Link href="/bank" className="font-medium text-navy-600 underline">hold requests</Link> screen.
      </p>
    );
  }

  const golden = data?.filter((c) => c.golden_hour).length ?? 0;
  const breached = data?.filter((c) => c.sla.breached).length ?? 0;

  return (
    <div className="space-y-6">
      {persona.role === "i4c_admin" && <DemoControls />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">{scope === "area" ? "Cases in my area" : "My queue"}</h1>
          <p className="text-sm text-slate-600">
            {scope === "area"
              ? "Every open case in your jurisdiction. Yours come first; you can read the others, and act on them only if you are senior to the case."
              : "Cases you own now. Golden Hour cases are pinned on top; the rest are sorted by deadline."}
          </p>
          <div role="group" aria-label="Which cases" className="mt-2 inline-flex overflow-hidden rounded-lg border border-slate-300 text-sm">
            {(["area", "mine"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setScope(s)} aria-pressed={scope === s}
                className={`px-3 py-1.5 ${scope === s ? "bg-navy-800 text-white" : "bg-white text-navy-800 hover:bg-slate-50"}`}>
                {s === "area" ? "All in my area" : "Mine only"}
              </button>
            ))}
          </div>
        </div>
        {data && (
          <div className="flex gap-2 text-sm">
            <Stat label="Open" value={data.length} />
            <Stat label="Golden Hour" value={golden} tone="red" />
            <Stat label="Breached" value={breached} tone="amber" />
          </div>
        )}
      </div>

      <ErrorNote error={error} />
      {BASE && !data && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {data?.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-slate-500">No open cases. Well done.</p>}

      {!!data?.length && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <caption className="sr-only">Open cases</caption>
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Case</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5">Officer</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Deadline</th>
                <th className="px-4 py-2.5"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className={`border-t border-slate-100 ${c.golden_hour ? "bg-red-50/60" : ""}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-mono font-medium">
                      <LevelTag level={c.level} /> {c.ack_no}
                    </div>
                    <div className="text-xs text-slate-500">Filed {ago(c.created_at)} · {c.citizen_phone_masked ?? "no phone"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">{c.golden_hour && <GoldenTag />} {c.subcategory_label}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.amount_lost ? inr(c.amount_lost) : "—"}</td>
                  <td className="px-4 py-3">
                    {c.mine
                      ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Yours</span>
                      : <span className="text-slate-700">{c.owner_name ?? "Unassigned"}</span>}
                  </td>
                  <td className="px-4 py-3">{STATUS_LABEL[c.status] ?? c.status}</td>
                  <td className="px-4 py-3"><SlaClock sla={c.sla} /></td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/officer/case/${c.id}`} className="inline-flex items-center gap-1 rounded-lg bg-navy-800 px-3 py-1.5 text-white hover:bg-navy-700">
                      Open <ChevronRight size={14} aria-hidden />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "red" | "amber" }) {
  const c = tone === "red" && value ? "border-red-200 bg-red-50 text-red-800" : tone === "amber" && value ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-white";
  return (
    <div className={`rounded-xl border px-3 py-1.5 ${c}`}>
      <span className="text-lg font-bold tabular-nums">{value}</span> <span className="text-xs">{label}</span>
    </div>
  );
}

/** Demo mode: SLA hours become seconds so judges can watch a case climb the ladder. */
function DemoControls() {
  const { persona } = useStaff();
  const { data, error, refresh } = usePoll<DemoMode>(() => api.demoMode(persona.id), 10000, [persona.id]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [speed, setSpeed] = useState(2);
  const [ack, setAck] = useState("");

  async function toggle() {
    if (!data) return;
    setBusy(true);
    try {
      await api.setDemoMode(persona.id, { enabled: !data.enabled, seconds_per_hour: speed });
      await refresh();
      setMsg(!data.enabled ? `Demo mode on: 1 SLA hour = ${speed}s. Applies to clocks started from now.` : "Demo mode off.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function scan() {
    setBusy(true);
    try {
      const r = await api.scan(persona.id);
      setMsg(`Scan done: ${r.escalated.length} escalated, ${r.warned.length} warned.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  /** Breach one case's SLA right now: the real escalation path runs, no waiting. */
  async function fastForward(e: React.FormEvent) {
    e.preventDefault();
    if (!ack.trim()) return;
    setBusy(true);
    try {
      const r = await api.fastForward(persona.id, ack.trim());
      setMsg(`${r.ack_no} escalated L${r.from_level} → L${r.level}. Press again to climb the next level.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="demo-h" className="rounded-xl border border-saffron-500/40 bg-saffron-50 p-4">
      <h2 id="demo-h" className="flex items-center gap-2 font-semibold text-navy-900"><Gauge size={18} aria-hidden /> Demo controls</h2>
      <ErrorNote error={error} />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <span>Demo mode is <strong>{data ? (data.enabled ? `ON (1h = ${data.seconds_per_hour}s)` : "OFF") : "…"}</strong></span>
        {!data?.enabled && (
          <label className="flex items-center gap-1">
            1 SLA hour =
            <input type="number" min={0.5} max={60} step={0.5} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5" /> s
          </label>
        )}
        <button onClick={toggle} disabled={busy || !data} className="rounded-lg bg-navy-800 px-3 py-1.5 font-medium text-white hover:bg-navy-700 disabled:opacity-50">
          {data?.enabled ? "Turn off" : "Turn on"}
        </button>
        <button onClick={scan} disabled={busy} className="inline-flex items-center gap-1 rounded-lg border border-navy-800 px-3 py-1.5 font-medium text-navy-800 hover:bg-white disabled:opacity-50">
          <Play size={14} aria-hidden /> Run escalation scan now
        </button>
      </div>
      <form onSubmit={fastForward} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="ff-ack">Skip the wait on case</label>
        <input id="ff-ack" value={ack} onChange={(e) => setAck(e.target.value)} placeholder="Acknowledgement no."
          className="w-48 rounded border border-slate-300 bg-white px-2 py-1" />
        <button type="submit" disabled={busy || !ack.trim()} className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-600 disabled:opacity-50">
          <FastForward size={14} aria-hidden /> Fast-forward SLA (escalate now)
        </button>
      </form>
      {msg && <p className="mt-2 text-sm text-slate-700" role="status">{msg}</p>}
    </section>
  );
}
