"use client";

import Link from "next/link";
import { useApp } from "./Providers";
import { USING_MOCK } from "@/citizen/lib/api";

export function Footer() {
  const { t, demo, setDemo } = useApp();
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-6xl px-4 py-8 grid gap-6 sm:grid-cols-3 text-sm text-slate-600">
        <div>
          <p className="font-semibold text-navy-900">{t("app_name")} 2.0</p>
          <p className="mt-1">
            A concept upgrade of cybercrime.gov.in for Shubharambh Hackathon 2026. Not an official government service.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Link href="/report" className="hover:underline">{t("nav_report")}</Link>
          <Link href="/check" className="hover:underline">{t("nav_check")}</Link>
          <Link href="/track" className="hover:underline">{t("nav_track")}</Link>
          <a href="https://sancharsaathi.gov.in" className="hover:underline" target="_blank" rel="noreferrer">Sanchar Saathi</a>
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={demo.enabled}
              onChange={(e) => setDemo({ ...demo, enabled: e.target.checked })}
            />
            <span>
              <b>{t("demo_mode")}</b>: 1 SLA hour = {demo.secondsPerHour}s
            </span>
          </label>
          {demo.enabled && (
            <label className="flex items-center gap-2">
              <span className="text-xs">Seconds per hour</span>
              <input
                type="range"
                min={5}
                max={60}
                value={demo.secondsPerHour}
                onChange={(e) => setDemo({ ...demo, secondsPerHour: Number(e.target.value) })}
              />
            </label>
          )}
          <p className="text-xs">Data source: {USING_MOCK ? "in-browser mock" : "live API"}</p>
        </div>
      </div>
    </footer>
  );
}
