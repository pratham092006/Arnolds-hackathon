"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, FileText, IndianRupee, Lightbulb, Phone, Search, ShieldCheck, Timer, TrendingUp } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { getTrends, type Trend } from "@/citizen/lib/api";

export default function Home() {
  const { t, tx } = useApp();
  const [trends, setTrends] = useState<Trend[]>([]);

  useEffect(() => {
    getTrends().then(setTrends).catch(() => setTrends([]));
  }, []);

  const cards = [
    { href: "/report?lost=1", icon: IndianRupee, title: t("card_lost_title"), sub: t("card_lost_sub"), tone: "action-loss" },
    { href: "/report", icon: FileText, title: t("card_report_title"), sub: t("card_report_sub"), tone: "action-report" },
    { href: "/check", icon: Search, title: t("card_check_title"), sub: t("card_check_sub"), tone: "action-check" },
    { href: "/track", icon: Timer, title: t("card_track_title"), sub: t("card_track_sub"), tone: "action-track" },
  ];

  return (
    <div>
      <section className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-8">
        <div className="portal-hero relative isolate overflow-hidden rounded-3xl text-white">
          <div className="relative z-10 max-w-2xl px-5 pt-8 pb-10 sm:px-10 sm:py-14 lg:px-12 lg:py-16">
            <h1 className="max-w-xl text-3xl font-bold leading-[1.13] tracking-tight sm:text-5xl">{t("hero_title")}</h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-indigo-100 sm:text-base">{t("hero_sub")}</p>
          </div>
          <div className="portal-hero-art decor" aria-hidden="true">
            <div className="portal-orbit portal-orbit-inner" />
            <div className="portal-orbit portal-orbit-outer" />
            <div className="portal-shield"><ShieldCheck size={83} strokeWidth={1.4} /></div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mt-4 grid auto-rows-fr grid-cols-2 gap-3 sm:mt-5 sm:gap-4 lg:grid-cols-4">
          {cards.map(({ href, icon: Icon, title, sub, tone }) => (
            <Link key={href} href={href} className={`action-tile ${tone} group`}>
              <span className="action-icon"><Icon size={21} aria-hidden /></span>
              <span className="text-sm font-bold leading-snug sm:text-lg">{title}</span>
              <span className="action-description text-xs leading-relaxed sm:text-sm">{sub}</span>
              <ArrowRight size={17} className="mt-auto shrink-0 transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          ))}
        </div>

        <div className="mt-6 card border-orange-200 bg-orange-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-orange-100 text-orange-800"><AlertTriangle size={20} aria-hidden /></span>
          <p className="text-orange-950 text-sm font-medium flex-1">{t("golden_hour_tip")}</p>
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
              {trends.map((tr) => (
                <li key={tr.label} className="card p-4 flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-800"><TrendingUp size={17} aria-hidden /></span>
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

        <dl className="mt-9 grid grid-cols-3 gap-2.5 text-center sm:gap-4">
          {[
            ["< 5 min", t("stat_time")],
            ["100%", t("stat_sla")],
            ["7", t("stat_langs")],
          ].map(([v, l]) => (
            <div key={l} className="card bg-indigo-50 px-2 py-4 sm:p-5">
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
