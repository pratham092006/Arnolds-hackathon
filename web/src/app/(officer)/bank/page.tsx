"use client";

import { useEffect, useState } from "react";
import { Landmark } from "lucide-react";
import { call, rupees, utc, type Hold } from "@/officer/api";
import { useOfficer } from "@/officer/Shell";

const NEXT: Record<string, { status: string; label: string; tone: string }[]> = {
  sent: [
    { status: "received", label: "Mark received", tone: "bg-navy-700 hover:bg-navy-800 text-white" },
    { status: "rejected", label: "Reject", tone: "border border-red-300 text-red-700 hover:bg-red-50" },
  ],
  received: [
    { status: "on_hold", label: "Funds on hold", tone: "bg-indiagreen-600 hover:bg-indiagreen-500 text-white" },
    { status: "rejected", label: "Reject", tone: "border border-red-300 text-red-700 hover:bg-red-50" },
  ],
};
const BADGE: Record<string, string> = { sent: "bg-saffron-50 text-saffron-600", received: "bg-navy-50 text-navy-800", on_hold: "bg-indiagreen-500 text-white", rejected: "bg-red-100 text-red-800" };

/** B2: simulated bank fraud desk for Golden Hour hold requests. */
export default function BankPage() {
  const { me } = useOfficer();
  const [rows, setRows] = useState<Hold[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => call<Hold[]>("/bank/requests").then((r) => alive && (setRows(r), setErr(""))).catch((e) => alive && setErr(e.message));
    load();
    const id = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [me?.id]);

  async function move(h: Hold, status: string) {
    setBusy(h.id);
    try {
      const note = status === "on_hold" ? `${rupees(h.amount)} frozen in the suspect account` : status === "received" ? "Hold request received by fraud desk" : "Funds already withdrawn by the suspect";
      const x = await call<Hold>(`/bank/requests/${h.id}/status`, { method: "POST", body: JSON.stringify({ status, note }) });
      setRows((p) => p?.map((r) => (r.id === x.id ? x : r)) ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2"><Landmark aria-hidden /> Fraud desk: hold requests</h1>
      <p className="text-sm text-slate-600">Golden Hour complaints ask the victim&apos;s bank to hold the money. Simulation for the demo; the citizen sees every change.</p>
      {err && <p className="mt-4 rounded-lg bg-red-50 text-red-800 p-3 text-sm">{err === "role not allowed" ? "Sign in as the bank persona to see hold requests." : err}</p>}
      <ul className="mt-5 space-y-3">
        {rows?.length === 0 && <li className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">No hold requests yet.</li>}
        {rows?.map((h) => (
          <li key={h.id} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-navy-900">{rupees(h.amount)} · {h.victim_bank}</p>
              <p className="text-sm text-slate-700">
                Suspect <span className="font-mono">{h.suspect_identifier ?? "unknown"}</span>
                {h.utr && <> · UTR <span className="font-mono">{h.utr}</span></>}
              </p>
              <p className="text-xs text-slate-600">Complaint #{h.complaint_id} · requested {utc(h.created_at)?.toLocaleString("en-IN")}</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${BADGE[h.status] ?? "bg-slate-100"}`}>{h.status.replace("_", " ")}</span>
            <div className="flex gap-2">
              {(NEXT[h.status] ?? []).map((n) => (
                <button key={n.status} disabled={busy === h.id} onClick={() => move(h, n.status)} className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50 ${n.tone}`}>
                  {n.label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
