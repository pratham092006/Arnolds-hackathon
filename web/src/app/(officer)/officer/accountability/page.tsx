"use client";

import { useEffect, useState } from "react";
import { Gavel } from "lucide-react";
import { call, fmtMinutes, ROLE_LABEL, utc, type Accountability } from "@/officer/api";
import { ReportCard } from "@/officer/ReportCard";
import { useOfficer } from "@/officer/Shell";

/** Rule 8: missed deadlines per officer in my area, and the reports behind them. */
export default function AccountabilityPage() {
  const { me } = useOfficer();
  const [data, setData] = useState<Accountability | null>(null);
  const [err, setErr] = useState("");
  const [who, setWho] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      call<Accountability>("/supervisor/accountability")
        .then((d) => {
          if (!alive) return;
          setData(d);
          setErr("");
        })
        .catch((e) => alive && setErr(e.message));
    load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [me?.id]);

  const reports = data?.reports.filter((r) => who == null || r.failed_officer_id === who) ?? [];
  const picked = data?.officers.find((o) => o.officer_id === who);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2"><Gavel size={22} aria-hidden /> Accountability</h1>
      <p className="text-sm text-slate-600 max-w-3xl">
        Every escalation files a permanent report against the officer who had the case: when they got it, the deadline, how late it went and what they did.
        Only cases in your area are shown.
      </p>
      {err && <p className="mt-4 rounded-lg bg-red-50 text-red-800 p-3 text-sm">{err === "role not allowed" ? "Only supervisors (SHO and above) see this page." : err}</p>}
      {!data && !err && <p className="mt-6 text-slate-600">Loading…</p>}

      {data && (
        <>
          <section className="relative mt-6 rounded-xl border border-slate-200 bg-white overflow-x-auto" aria-labelledby="officers-h">
            <h2 id="officers-h" className="px-4 pt-4 font-semibold text-navy-900">Officers with missed deadlines</h2>
            {data.officers.length === 0 ? (
              <p className="p-4 text-sm text-slate-600">No missed deadlines in your area.</p>
            ) : (
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-slate-600 border-b border-slate-200">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">Officer</th>
                    <th scope="col" className="px-4 py-2 font-medium text-right">Missed deadlines</th>
                    <th scope="col" className="px-4 py-2 font-medium text-right">Golden Hour misses</th>
                    <th scope="col" className="px-4 py-2 font-medium text-right">Citizen escalations</th>
                    <th scope="col" className="px-4 py-2 font-medium text-right">Worst delay</th>
                    <th scope="col" className="px-4 py-2 font-medium">Last miss</th>
                    <th scope="col" className="px-4 py-2"><span className="sr-only">Filter</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.officers.map((o) => (
                    <tr key={o.officer_id} className={`border-b border-slate-100 last:border-0 ${who === o.officer_id ? "bg-navy-50" : ""}`}>
                      <td className="px-4 py-2">
                        <span className="font-semibold text-navy-900">{o.name}</span>
                        <span className="block text-xs text-slate-600">{ROLE_LABEL[o.role] ?? o.role}{o.station ? ` · ${o.station}` : ""}</span>
                      </td>
                      <td className={`px-4 py-2 text-right tabular-nums font-semibold ${o.missed_deadlines ? "text-red-800" : ""}`}>{o.missed_deadlines}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{o.golden_hour_misses}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{o.citizen_escalations}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmtMinutes(o.worst_overdue_minutes)}</td>
                      <td className="px-4 py-2 whitespace-nowrap">{utc(o.last_miss_at)?.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) ?? "—"}</td>
                      <td className="px-4 py-2 text-right">
                        <button
                          onClick={() => setWho(who === o.officer_id ? null : o.officer_id)}
                          aria-pressed={who === o.officer_id}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                        >
                          {who === o.officer_id ? "Show all" : "Their reports"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="mt-6" aria-labelledby="reports-h">
            <h2 id="reports-h" className="font-semibold text-navy-900">
              {picked ? `Reports on ${picked.name}` : "Latest reports"} ({reports.length})
            </h2>
            {reports.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">No reports yet.</p>
            ) : (
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                {reports.map((r) => <ReportCard key={r.id} r={r} showCase />)}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
