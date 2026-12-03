"use client";

import { BarChart3, Lightbulb } from "lucide-react";
import { api, BASE, type StateStats, type Trend } from "@/officer/lib/api";
import { ErrorNote, usePoll } from "@/officer/components/Staff";

/** F1/F2: public transparency dashboard. Aggregates only; no personal data. */
export default function DashboardPage() {
  const stats = usePoll<StateStats[]>(api.stats, 30000, []);
  const trends = usePoll<Trend[]>(api.trends, 30000, []);
  const rows = stats.data ?? [];
  const total = rows.reduce((n, r) => n + r.complaints, 0);
  const escalatedToI4C = rows.reduce((n, r) => n + (r.escalations_by_level["4"] ?? 0), 0);
  const compliance = total
    ? Math.round(rows.reduce((n, r) => n + (r.sla_compliance_percent ?? 0) * r.complaints, 0) / total)
    : null;
  const maxTrend = Math.max(1, ...(trends.data ?? []).map((t) => t.count));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-900"><BarChart3 size={22} aria-hidden /> Public transparency dashboard</h1>
        <p className="text-sm text-slate-600">How fast police respond to cyber-crime complaints, by state. Anonymised aggregates, updated every minute.</p>
      </div>
      <ErrorNote error={stats.error ?? trends.error} />
      {BASE && !stats.data && !stats.error && <p className="text-sm text-slate-500">Loading…</p>}

      {stats.data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi label="Complaints" value={total.toLocaleString("en-IN")} />
          <Kpi label="Answered within SLA" value={compliance == null ? "—" : `${compliance}%`} />
          <Kpi label="Reached I4C (all levels missed)" value={String(escalatedToI4C)} />
        </div>
      )}

      {rows.length > 0 && (
        <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="px-4 pt-4 text-left font-semibold text-navy-900">By state</caption>
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">State</th>
                <th className="px-4 py-2.5 text-right">Complaints</th>
                <th className="px-4 py-2.5 text-right">Median first response</th>
                <th className="px-4 py-2.5">SLA compliance</th>
                <th className="px-4 py-2.5 text-right">Escalations L1 / L2 / L3 / L4</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.state} className="border-t border-slate-100">
                  <th scope="row" className="px-4 py-3 text-left font-medium">{r.state}</th>
                  <td className="px-4 py-3 text-right tabular-nums">{r.complaints}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.median_first_response_hours == null ? "—" : `${r.median_first_response_hours.toFixed(1)} h`}</td>
                  <td className="px-4 py-3">
                    {r.sla_compliance_percent == null ? "—" : (
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                          <div className={`h-full ${r.sla_compliance_percent >= 80 ? "bg-indiagreen-500" : r.sla_compliance_percent >= 50 ? "bg-saffron-500" : "bg-red-600"}`}
                            style={{ width: `${r.sla_compliance_percent}%` }} />
                        </div>
                        <span className="tabular-nums">{Math.round(r.sla_compliance_percent)}%</span>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{["1", "2", "3", "4"].map((l) => r.escalations_by_level[l] ?? 0).join(" / ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {!!trends.data?.length && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-navy-900">Top scams this week</h2>
          <ol className="space-y-3">
            {trends.data.map((t) => (
              <li key={t.subcategory}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{t.label}</span>
                  <span className="tabular-nums text-slate-600">{t.count} reports</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                  <div className="h-full bg-navy-500" style={{ width: `${(t.count / maxTrend) * 100}%` }} />
                </div>
                <p className="mt-1 flex gap-1 text-xs text-slate-600"><Lightbulb size={13} className="mt-px shrink-0 text-saffron-600" aria-hidden />{t.prevention_tip}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-3xl font-bold tabular-nums text-navy-900">{value}</p>
      <p className="text-sm text-slate-600">{label}</p>
    </div>
  );
}
