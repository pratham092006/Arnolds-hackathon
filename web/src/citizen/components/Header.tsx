"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Accessibility, ChartNoAxesCombined, ClipboardList, FileText, House, Phone, Search, ShieldCheck } from "lucide-react";
import { useApp } from "./Providers";
import { LANGS, type Lang } from "@/citizen/lib/i18n";

export function Header() {
  const { t, prefs, setPrefs } = useApp();
  const path = usePathname();
  const [a11yOpen, setA11yOpen] = useState(false);

  const nav = [
    { href: "/", label: t("nav_home"), icon: House },
    { href: "/report", label: t("nav_report"), icon: FileText },
    { href: "/check", label: t("nav_check"), icon: Search },
    { href: "/track", label: t("nav_track"), icon: ClipboardList },
    { href: "/dashboard", label: t("nav_stats"), icon: ChartNoAxesCombined },
  ];

  const isActive = (href: string) => href === "/" ? path === "/" : path === href || path.startsWith(href + "/");

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-portal-ink text-white shadow-sm">
        <a href="#main" className="sr-only-focusable z-50 bg-indigo-700 text-white px-3 py-2 absolute left-2 top-2 rounded">
          {t("skip_content")}
        </a>
        <div className="tricolor h-1 w-full" aria-hidden />
        <div className="bg-white/5 text-indigo-100 text-xs">
          <div className="mx-auto max-w-6xl px-4 py-1.5 sm:px-6 flex items-center justify-between gap-3">
            <span className="min-w-0 leading-snug sm:truncate">{t("gov_strip")}</span>
            <div className="flex items-center gap-3 shrink-0">
              <label className="sr-only" htmlFor="lang">{t("language")}</label>
              <select
                id="lang"
                value={prefs.lang}
                onChange={(e) => setPrefs({ lang: e.target.value as Lang })}
                className="bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-white"
              >
                {LANGS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setA11yOpen((v) => !v)}
                aria-expanded={a11yOpen}
                aria-controls="a11y-panel"
                aria-label={t("a11y")}
                className="flex items-center gap-1 hover:underline"
              >
                <Accessibility size={14} aria-hidden /> <span className="hidden sm:inline">{t("a11y")}</span>
              </button>
            </div>
          </div>
          {a11yOpen && (
            <div id="a11y-panel" className="mx-auto max-w-6xl px-4 pb-2 flex flex-wrap gap-4">
              {(
                [
                  ["largeText", t("large_text")],
                  ["highContrast", t("high_contrast")],
                  ["lowBandwidth", t("low_bandwidth")],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={prefs[k]} onChange={(e) => setPrefs({ [k]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <span className="grid place-items-center h-10 w-10 rounded-xl bg-indigo-500 text-white shrink-0">
              <ShieldCheck size={22} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block font-bold text-white leading-tight">{t("app_name")} 2.0</span>
              <span className="block text-[11px] text-indigo-200 leading-tight truncate">{t("tagline")}</span>
            </span>
          </Link>

          <nav aria-label="Main" className="hidden md:flex items-center gap-1">
            {nav.map((n) => {
              const active = isActive(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={`px-3 py-2 rounded-lg text-sm font-medium ${active ? "bg-indigo-400/25 text-white" : "text-indigo-100 hover:bg-white/10"}`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="tel:1930"
              className="flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-2 text-sm font-semibold"
            >
              <Phone size={16} aria-hidden /> 1930
            </a>
          </div>
        </div>
      </header>
      <nav aria-label="Mobile" className="portal-tabbar md:hidden">
        {nav.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}>
            <span className="portal-tab-icon"><Icon size={19} aria-hidden /></span>
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
