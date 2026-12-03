"use client";

import { useState } from "react";
import { Landmark } from "lucide-react";
import { api, BASE, inr, ago, type Hold } from "@/officer/lib/api";
import { ErrorNote, usePoll, useStaff } from "@/officer/components/Staff";

const NEXT: Record<Hold["status"], { status: Hold["status"]; label: string; note: string; primary?: boolean }[]> = {
  sent: [
    { status: "received", label: "Acknowledge receipt", note: "Fraud desk received the hold request", primary: true },
    { status: "rejected", label: "Reject", note: "Beneficiary account not with this bank" },
  ],
  received: [
    { status: "on_hold", label: "Mark amount on hold", note: "Amount frozen in beneficiary account", primary: true },
    { status: "rejected", label: "Reject", note: "Funds already withdrawn" },
  ],
  on_hold: [],
  rejected: [],
};

const TONE: Record<Hold["status"], string> = {
  sent: "bg-amber-100 text-amber-900",
  received: "bg-sky-100 text-sky-900",
  on_hold: "bg-emerald-100 text-emerald-900",
  rejected: "bg-slate-200 text-slate-700",
};

/** B4: simulated bank fraud desk receiving Golden Hour hold requests. */
export default function BankPage() {
  const { persona } = useStaff();
  const isBank = persona.role === "bank";
  const { data, error, refresh } = usePoll<Hold[]>(() => (isBank ? api.holds(persona.id) : Promise.resolve([])), 3000, [persona.id, isBank]);
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!isBank) return <p className="text-sm">This screen is for the bank fraud desk. Switch persona to “SBI Fraud Desk” at the top right.</p>;

  async function move(h: Hold, status: Hold["status"], note: string) {
    setBusy(h.id);
    try {
      await api.setHold(persona.id, h.id, status, note);
      setActionError(null);
      await refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-900"><Landmark size={22} aria-hidden /> Hold requests</h1>
        <p className="text-sm text-slate-600">Golden Hour requests from Cyber Suraksha. Simulated for the demo: no real bank is contacted.</p>
      </div>
      <ErrorNote error={error ?? actionError} />
      {BASE && !data && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {data?.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-slate-500">No hold requests yet.</p>}

      <ul className="grid gap-4 md:grid-cols-2">
        {data?.map((h) => (
          <li key={h.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-2xl font-bold tabular-nums text-navy-900">{inr(h.amount)}</p>
                <p className="text-xs text-slate-500">Request #{h.id} · case {h.complaint_id} · {ago(h.created_at)}</p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[h.status]}`}>{h.status.replace("_", " ")}</span>
            </div>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-slate-500">Victim bank</dt><dd>{h.victim_bank}</dd>
              <dt className="text-slate-500">UTR</dt><dd className="font-mono">{h.utr ?? "—"}</dd>
              <dt className="text-slate-500">Suspect</dt><dd className="break-all font-mono">{h.suspect_identifier ?? "—"}</dd>
            </dl>
            {NEXT[h.status].length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {NEXT[h.status].map((n) => (
                  <button key={n.status} disabled={busy === h.id} onClick={() => move(h, n.status, n.note)}
                    className={n.primary ? "rounded-lg bg-indiagreen-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indiagreen-500 disabled:opacity-50"
                      : "rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50"}>
                    {n.label}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
