"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, FileText, IndianRupee, Lightbulb, Phone, Search, ShieldAlert, Timer, TrendingUp } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { getTrends, type Trend } from "@/citizen/lib/api";

export default function Home() {
  const { t, tx } = useApp();
  const [trends, setTrends] = useState<Trend[]>([]);

  useEffect(() => {
    getTrends().then(setTrends).catch(() => setTrends([]));
  }, []);

  const cards = [
    { href: "/report?lost=1", icon: IndianRupee, title: t("card_lost_title"), sub: t("card_lost_sub"), tone: "bg-red-600 text-white hover:bg-red-700", iconTone: "bg-white/20" },
    { href: "/report", icon: FileText, title: t("card_report_title"), sub: t("card_report_sub"), tone: "bg-white hover:border-navy-500", iconTone: "bg-navy-50 text-navy-700" },
    { href: "/check", icon: Search, title: t("card_check_title"), sub: t("card_check_sub"), tone: "bg-white hover:border-navy-500", iconTone: "bg-saffron-50 text-saffron-600" },
    { href: "/track", icon: Timer, title: t("card_track_title"), sub: t("card_track_sub"), tone: "bg-white hover:border-navy-500", iconTone: "bg-green-50 text-indiagreen-600" },
  ];

  return (
    <div>
      <section className="bg-gradient-to-b from-navy-900 to-navy-800 text-white">
        <div className="mx-auto max-w-6xl px-4 pt-10 pb-24 sm:pt-14">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium">
              <ShieldAlert size={14} aria-hidden /> {t("reimagined")}
            </p>
            <h1 className="mt-4 text-3xl sm:text-5xl font-bold leading-tight">{t("hero_title")}</h1>
            <p className="mt-4 text-navy-100 text-base sm:text-lg">{t("hero_sub")}</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 -mt-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map(({ href, icon: Icon, title, sub, tone, iconTone }) => (
            <Link
              key={href}
              href={href}
              className={`card group p-5 flex flex-col gap-3 shadow-sm transition ${tone}`}
            >
              <span className={`grid place-items-center h-11 w-11 rounded-xl ${iconTone}`}>
                <Icon size={22} aria-hidden />
              </span>
              <span className="text-lg font-semibold leading-snug">{title}</span>
              <span className={`text-sm ${href.includes("lost") ? "" : "opacity-80"}`}>{sub}</span>
              <ArrowRight size={18} className="mt-auto transition group-hover:translate-x-1" aria-hidden />
            </Link>
          ))}
        </div>

        <div className="mt-6 card border-red-200 bg-red-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <AlertTriangle className="text-red-600 shrink-0" aria-hidden />
          <p className="text-red-900 flex-1">{t("golden_hour_tip")}</p>
          <a href="tel:1930" className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 font-semibold text-white hover:bg-red-700">
            <Phone size={16} aria-hidden /> {t("call_1930")}
          </a>
        </div>

        {trends.length > 0 && (
          <section className="mt-10" aria-labelledby="trend-h">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h2 id="trend-h" className="text-xl font-bold text-navy-900 flex items-center gap-2">
                  <TrendingUp size={20} className="text-red-600" aria-hidden /> {t("trend_title")}
                </h2>
                <p className="text-sm text-slate-600 mt-1">{t("trend_sub")}</p>
              </div>
              <Link href="/check" className="text-sm font-semibold text-navy-700 hover:underline inline-flex items-center gap-1">
                {t("trend_check")} <ArrowRight size={14} aria-hidden />
              </Link>
            </div>
            <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {trends.map((tr, i) => (
                <li key={tr.label} className="card p-4 flex gap-3">
                  <span className="grid place-items-center h-8 w-8 shrink-0 rounded-full bg-red-50 text-red-700 font-bold text-sm" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-navy-900 leading-snug">{tx(tr.label)}</p>
                    {tr.count != null && <p className="text-xs text-slate-600">{t("trend_count", { n: tr.count })}</p>}
                    <p className="mt-2 text-sm text-slate-700 flex gap-1.5">
                      <Lightbulb size={16} className="shrink-0 mt-0.5 text-saffron-600" aria-hidden /> {tx(tr.tip)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <dl className="mt-10 grid grid-cols-3 gap-4 text-center">
          {[
            ["< 5 min", t("stat_time")],
            ["100%", t("stat_sla")],
            ["7", t("stat_langs")],
          ].map(([v, l]) => (
            <div key={l} className="card p-4">
              <dt className="sr-only">{l}</dt>
              <dd className="text-2xl sm:text-3xl font-bold text-navy-800">{v}</dd>
              <dd className="text-xs sm:text-sm text-slate-600 mt-1">{l}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            [t("how1_h"), t("how1_p")],
            [t("how2_h"), t("how2_p")],
            [t("how3_h"), t("how3_p")],
          ].map(([h, p]) => (
            <div key={h} className="card p-5">
              <h2 className="font-semibold text-navy-900">{h}</h2>
              <p className="mt-2 text-sm text-slate-600">{p}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
