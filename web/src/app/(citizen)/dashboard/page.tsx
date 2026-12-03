"use client";

import { useEffect, useState } from "react";
import { BarChart3, Clock, FileText, ShieldCheck, TrendingUp } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { getPublicStats, getTrends, type StateStats, type Trend } from "@/citizen/lib/api";
import { LADDER } from "@/citizen/lib/sla";

/** "1 min", "5 h", "2.5 days": the API reports real (not demo-compressed) hours. */
function duration(hours: number | null, t: (k: "dash_min" | "dash_hours" | "dash_days", v: Record<string, string | number>) => string) {
  if (hours == null) return "–";
  if (hours < 1) return t("dash_min", { n: Math.max(1, Math.round(hours * 60)) });
  if (hours < 48) return t("dash_hours", { n: Math.round(hours * 10) / 10 });
  return t("dash_days", { n: Math.round((hours / 24) * 10) / 10 });
}

function Tile({ icon: Icon, label, value, note }: { icon: typeof Clock; label: string; value: string; note?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-slate-600 flex items-center gap-1.5">
        <Icon size={16} aria-hidden /> {label}
      </p>
      <p className="mt-1 text-3xl font-bold text-navy-900 tabular-nums">{value}</p>
      {note && <p className="text-xs text-slate-600 mt-1">{note}</p>}
    </div>
  );
}

export default function Dashboard() {
  const { t, tx, locale } = useApp();
  const [rows, setRows] = useState<StateStats[] | null>(null);
  const [error, setError] = useState(false);
  const [trends, setTrends] = useState<Trend[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      getPublicStats()
        .then((r) => alive && (setRows(r), setError(false)))
        .catch(() => alive && setError(true));
      getTrends().then((r) => alive && setTrends(r)).catch(() => {});
    };
    load();
    const id = setInterval(load, 60_000); // the server caches for 60 s
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const n = (x: number) => x.toLocaleString(locale);
  const total = rows?.reduce((s, r) => s + r.complaints, 0) ?? 0;
  // Share with no recorded breach; includes unanswered/open complaints.
  const met = rows?.reduce((s, r) => s + ((r.slaCompliancePercent ?? 0) / 100) * r.complaints, 0) ?? 0;
  const escalations = rows?.reduce((s, r) => s + Object.values(r.escalationsByLevel).reduce((a, b) => a + b, 0), 0) ?? 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
        <BarChart3 size={24} aria-hidden /> {t("dash_title")}
      </h1>
      <p className="mt-1 text-slate-600 max-w-2xl">{t("dash_sub")}</p>

      {error && !rows && <p role="alert" className="mt-6 rounded-lg bg-red-50 text-red-800 p-3 text-sm">{t("dash_error")}</p>}
      {!rows && !error && <p className="mt-6 text-slate-600" aria-live="polite">{t("loading")}</p>}

      {rows && (
        <>
          <section aria-label={t("dash_total")} className="mt-6 grid gap-3 sm:grid-cols-3">
            <Tile icon={FileText} label={t("dash_complaints")} value={n(total)} />
            <Tile icon={ShieldCheck} label={t("dash_sla")} value={total ? `${Math.round((100 * met) / total)}%` : "–"} note={t("dash_sla_note")} />
            <Tile icon={TrendingUp} label={t("dash_escalated")} value={n(escalations)} note={t("dash_escalated_note")} />
          </section>

          <h2 className="mt-10 text-xl font-bold text-navy-900">{t("dash_by_state")}</h2>
          {rows.length === 0 && <p className="mt-3 text-slate-600">{t("dash_none")}</p>}
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {rows.map((r) => {
              const pct = r.slaCompliancePercent;
              return (
                <li key={r.state} className="card p-4">
                  <h3 className="font-semibold text-navy-900 text-lg">{tx(r.state)}</h3>
                  <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <dt className="text-slate-600">{t("dash_complaints")}</dt>
                      <dd className="font-semibold tabular-nums">{n(r.complaints)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-600 flex items-center gap-1"><Clock size={14} aria-hidden /> {t("dash_response")}</dt>
                      <dd className="font-semibold tabular-nums">{duration(r.medianFirstResponseHours, t)}</dd>
                    </div>
                  </dl>
                  <div className="mt-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600" id={`sla-${r.state}`}>{t("dash_sla")}</span>
                      <span className="font-semibold tabular-nums">{pct == null ? "–" : `${Math.round(pct)}%`}</span>
                    </div>
                    <div
                      className="mt-1 h-2.5 rounded-full bg-slate-100 overflow-hidden"
                      role="meter"
                      aria-labelledby={`sla-${r.state}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct == null ? undefined : Math.round(pct)}
                    >
                      <div className="h-full rounded-full bg-navy-700" style={{ width: `${pct ?? 0}%` }} />
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-slate-600">{t("dash_levels")}</p>
                  <ul className="mt-1 grid sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    {[1, 2, 3, 4].map((lvl) => (
                      <li key={lvl} className="flex justify-between gap-2">
                        <span className="truncate" title={tx(LADDER[lvl].owner)}>
                          {LADDER[lvl].short} · {tx(LADDER[lvl].owner).split(" (")[0]}
                        </span>
                        <span className="font-semibold tabular-nums">{n(r.escalationsByLevel[lvl] ?? 0)}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
          <p className="mt-6 text-xs text-slate-600">{t("dash_note")}</p>
          {trends.length > 0 && <section className="mt-8">
            <h2 className="text-xl font-bold text-navy-900">{t("trend_title")}</h2>
            <p className="mt-1 text-sm text-slate-600">{t("trend_sub")}</p>
            <ol className="mt-3 grid gap-3 sm:grid-cols-2">
              {trends.map((trend) => <li key={trend.label} className="card p-4">
                <h3 className="font-semibold">{tx(trend.label)}</h3>
                {trend.count != null && <p className="text-sm text-slate-600">{t("trend_count", { n: trend.count })}</p>}
                <p className="mt-2 text-sm">{tx(trend.tip)}</p>
              </li>)}
            </ol>
          </section>}
        </>
      )}
    </div>
  );
}
