"use client";

import { useEffect, useState } from "react";
import { Download, RefreshCw, WifiOff, X } from "lucide-react";
import { useApp } from "./Providers";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "cs_install_dismissed";

/**
 * Registers /sw.js (production builds only, so dev never serves stale
 * files), and shows the offline banner, the install prompt and a
 * "new version" notice.
 */
export function PwaSupport() {
  const { t } = useApp();
  const [offline, setOffline] = useState(false);
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(DISMISS_KEY) === "1";
      } catch {
        /* ignore */
      }
      if (!dismissed) setInstallEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;

    // Hand the worker every chunk this page already loaded, so it is cached too.
    const sendLoadedUrls = (sw: ServiceWorker | null) => {
      if (!sw) return;
      const urls = performance.getEntriesByType("resource").map((e) => e.name);
      sw.postMessage({ type: "CACHE_URLS", urls });
    };

    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        if (cancelled) return;
        if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          nw?.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) setWaiting(nw);
          });
        });
        navigator.serviceWorker.ready.then((r) => sendLoadedUrls(r.active));
      })
      .catch(() => {
        /* SW unsupported or blocked: the app still works online */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {offline && (
        <div role="status" className="bg-slate-900 text-white text-sm">
          <div className="mx-auto max-w-6xl px-4 py-2 flex items-center gap-2">
            <WifiOff size={16} aria-hidden className="shrink-0" />
            <span>{t("offline_banner")}</span>
          </div>
        </div>
      )}

      {waiting && (
        <div role="status" className="bg-navy-50 text-navy-900 text-sm border-b border-navy-100">
          <div className="mx-auto max-w-6xl px-4 py-2 flex items-center gap-3">
            <span className="flex-1">{t("update_ready")}</span>
            <button
              onClick={() => {
                waiting.postMessage({ type: "SKIP_WAITING" });
                window.location.reload();
              }}
              className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:underline"
            >
              <RefreshCw size={14} aria-hidden /> {t("reload")}
            </button>
          </div>
        </div>
      )}

      {installEvt && (
        <div className="fixed inset-x-3 bottom-3 z-50 sm:left-auto sm:right-4 sm:bottom-4 sm:w-96">
          <div className="card shadow-xl p-4 flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-xl shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-navy-900">{t("install_app")}</p>
              <p className="text-sm text-slate-600">{t("install_sub")}</p>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={async () => {
                    await installEvt.prompt();
                    await installEvt.userChoice;
                    setInstallEvt(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-navy-700 hover:bg-navy-800 text-white px-3 py-2 text-sm font-semibold"
                >
                  <Download size={16} aria-hidden /> {t("install_btn")}
                </button>
                <button
                  onClick={() => {
                    try {
                      localStorage.setItem(DISMISS_KEY, "1");
                    } catch {
                      /* ignore */
                    }
                    setInstallEvt(null);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {t("not_now")}
                </button>
              </div>
            </div>
            <button onClick={() => setInstallEvt(null)} aria-label={t("not_now")} className="p-1 text-slate-400 hover:text-slate-700">
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
