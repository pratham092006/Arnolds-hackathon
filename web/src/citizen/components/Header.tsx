"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Accessibility, Phone, ShieldCheck, Menu, X } from "lucide-react";
import { useApp } from "./Providers";
import { LANGS, type Lang } from "@/citizen/lib/i18n";

export function Header() {
  const { t, prefs, setPrefs } = useApp();
  const path = usePathname();
  const [a11yOpen, setA11yOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const nav = [
    { href: "/", label: t("nav_home") },
    { href: "/report", label: t("nav_report") },
    { href: "/check", label: t("nav_check") },
    { href: "/track", label: t("nav_track") },
    { href: "/dashboard", label: t("nav_stats") },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <a href="#main" className="sr-only-focusable bg-saffron-500 text-white px-3 py-2 absolute left-2 top-2 rounded">
        {t("skip_content")}
      </a>
      <div className="tricolor h-1 w-full" aria-hidden />
      <div className="bg-navy-900 text-white text-xs">
        <div className="mx-auto max-w-6xl px-4 py-1.5 flex items-center justify-between gap-3">
          <span className="truncate">{t("gov_strip")}</span>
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

      <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <span className="grid place-items-center h-10 w-10 rounded-xl bg-navy-800 text-white shrink-0">
            <ShieldCheck size={22} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block font-bold text-navy-900 leading-tight">{t("app_name")} 2.0</span>
            <span className="block text-[11px] text-slate-600 leading-tight truncate">{t("tagline")}</span>
          </span>
        </Link>

        <nav aria-label="Main" className="hidden md:flex items-center gap-1">
          {nav.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`px-3 py-2 rounded-lg text-sm font-medium ${active ? "bg-navy-50 text-navy-800" : "text-slate-600 hover:bg-slate-100"}`}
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
          <button
            className="md:hidden p-2 rounded-lg hover:bg-slate-100"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={t("menu")}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav aria-label="Mobile" className="md:hidden border-t border-slate-200 px-4 py-2 flex flex-col">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className="py-2.5 font-medium text-slate-700">
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
