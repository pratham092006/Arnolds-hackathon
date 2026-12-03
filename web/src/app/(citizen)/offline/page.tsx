"use client";

import Link from "next/link";
import { Phone, RefreshCw, WifiOff } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";

/** Shown by the service worker when a page that was never cached is opened offline. */
export default function OfflinePage() {
  const { t } = useApp();
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <span className="mx-auto grid place-items-center h-16 w-16 rounded-full bg-slate-100 text-slate-600">
        <WifiOff size={30} aria-hidden />
      </span>
      <h1 className="mt-5 text-2xl font-bold text-navy-900">{t("offline_title")}</h1>
      <p className="mt-2 text-slate-600">{t("offline_body")}</p>
      <p className="mt-2 text-slate-600">{t("offline_works")}</p>

      <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
        <button
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white px-5 py-3 font-semibold"
        >
          <RefreshCw size={18} aria-hidden /> {t("retry")}
        </button>
        <Link href="/" className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 font-semibold">
          {t("nav_home")}
        </Link>
      </div>

      <div className="mt-8 card border-red-200 bg-red-50 p-4">
        <p className="text-red-900">{t("offline_1930")}</p>
        <a href="tel:1930" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 font-semibold">
          <Phone size={16} aria-hidden /> {t("call_1930")}
        </a>
      </div>
    </div>
  );
}
