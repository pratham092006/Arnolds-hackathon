"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Siren } from "lucide-react";
import { call, utc, type EscalationItem } from "@/officer/api";
import { Countdown } from "@/officer/Countdown";
import { useOfficer } from "@/officer/Shell";

/** E3: escalated or breaching cases in my area, with who let the deadline lapse. */
export default function EscalationsPage() {
  const { me } = useOfficer();
  const [rows, setRows] = useState<EscalationItem[] | null>(null);
  const [at, setAt] = useState(0);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    const load = () =>
      call<EscalationItem[]>("/supervisor/escalations")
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="text-2xl font-bold text-navy-900">Escalations in my area</h1>
      <p className="text-sm text-slate-600">Cases that climbed past L0 or are past their deadline. Missed deadlines are recorded against the officer.</p>
      {err && <p className="mt-4 rounded-lg bg-red-50 text-red-800 p-3 text-sm">{err === "role not allowed" ? "Only supervisors (SHO and above) see this page." : err}</p>}
      <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">Complaint</th>
              <th className="px-4 py-2.5 font-medium">Level now</th>
              <th className="px-4 py-2.5 font-medium">Owner</th>
              <th className="px-4 py-2.5 font-medium">Missed deadline</th>
              <th className="px-4 py-2.5 font-medium">Open for</th>
              <th className="px-4 py-2.5 font-medium">Time to act</th>
            </tr>
          </thead>
          <tbody>
            {rows?.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-600">Nothing escalated in your area.</td></tr>
            )}
            {rows?.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link href={`/officer/cases/${r.id}`} className="font-mono font-semibold text-navy-700 hover:underline">{r.ack_no}</Link>
                  <span className="block text-xs text-slate-600">
                    {r.golden_hour && <Siren size={11} className="inline text-red-600 mr-1" aria-label="Golden Hour" />}
                    {r.subcategory_label}
                  </span>
                </td>
                <td className="px-4 py-3"><span className="rounded-full bg-red-50 text-red-800 px-2 py-0.5 text-xs font-semibold">L{r.level}</span> {r.level_label}</td>
                <td className="px-4 py-3">{r.owner_name ?? "—"}</td>
                <td className="px-4 py-3 text-red-800">{r.breached_by.length ? r.breached_by.join(", ") : "—"}
                  {r.escalated_at && <span className="block text-xs text-slate-600">escalated {utc(r.escalated_at)?.toLocaleTimeString("en-IN")}</span>}
                </td>
                <td className="px-4 py-3 tabular-nums">{r.open_for_hours < 1 ? `${Math.round(r.open_for_hours * 60)} min` : `${r.open_for_hours.toFixed(1)} h`}</td>
                <td className="px-4 py-3"><Countdown sla={r.sla} fetchedAt={at} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
