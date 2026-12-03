"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Siren } from "lucide-react";
import { call, rupees, utc, type QueueItem } from "@/officer/api";
import { Countdown } from "@/officer/Countdown";
import { useOfficer } from "@/officer/Shell";

const STATUS: Record<string, string> = {
  submitted: "New", assigned: "Assigned", under_investigation: "Investigating", info_requested: "Waiting on citizen", action_taken: "Action taken",
};

/** E1: my open cases, Golden Hour first, then nearest deadline. */
export default function QueuePage() {
  const { me } = useOfficer();
  const [rows, setRows] = useState<QueueItem[] | null>(null);
  const [at, setAt] = useState(0);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () =>
      call<QueueItem[]>("/officer/queue")
        .then((r) => {
          if (!alive) return;
          setRows(r);
          setAt(Date.now());
          setErr("");
        })
        .catch((e) => alive && setErr(e.message));
    load();
    const id = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [me?.id]);

  const golden = rows?.filter((r) => r.golden_hour).length ?? 0;
  const overdue = rows?.filter((r) => !r.sla.paused && (r.sla.seconds_left ?? 1) <= 0).length ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">My queue</h1>
          <p className="text-sm text-slate-600">Cases you own right now. Updates every 3 seconds.</p>
        </div>
        <dl className="flex gap-3 text-center">
          {[["Open", rows?.length ?? "–"], ["Golden Hour", golden], ["Overdue", overdue]].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-white border border-slate-200 px-4 py-2">
              <dd className={`text-xl font-bold ${l === "Overdue" && overdue ? "text-red-700" : "text-navy-900"}`}>{v}</dd>
              <dt className="text-xs text-slate-600">{l}</dt>
            </div>
          ))}
        </dl>
      </div>

      {err && <p className="mt-4 rounded-lg bg-red-50 text-red-800 p-3 text-sm">{err}</p>}

      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">Complaint</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium text-right">Amount</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium">Time to act</th>
              <th className="px-4 py-2.5 font-medium">Citizen</th>
            </tr>
          </thead>
          <tbody>
            {rows?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-600">No open cases. New complaints appear here automatically.</td>
              </tr>
            )}
            {rows?.map((r) => (
              <tr key={r.id} className={`border-t border-slate-100 hover:bg-slate-50 ${r.golden_hour ? "bg-red-50/40" : ""}`}>
                <td className="px-4 py-3">
                  <Link href={`/officer/cases/${r.id}`} className="font-mono font-semibold text-navy-700 hover:underline">{r.ack_no}</Link>
                  <span className="block text-xs text-slate-600">L{r.level} · filed {utc(r.created_at)?.toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</span>
                </td>
                <td className="px-4 py-3">
                  {r.golden_hour && (
                    <span className="mr-1.5 inline-flex items-center gap-1 rounded-full bg-red-600 text-white px-2 py-0.5 text-xs font-semibold">
                      <Siren size={12} aria-hidden /> Golden Hour
                    </span>
                  )}
                  {r.subcategory_label}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{r.amount_lost ? rupees(r.amount_lost) : "—"}</td>
                <td className="px-4 py-3">{STATUS[r.status] ?? r.status}</td>
                <td className="px-4 py-3"><Countdown sla={r.sla} fetchedAt={at} /></td>
                <td className="px-4 py-3 font-mono text-slate-700">{r.citizen_phone_masked ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
