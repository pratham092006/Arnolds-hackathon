"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { CONTENT, DICT, LANGS, format, type Lang, type TKey } from "@/citizen/lib/i18n";
import { DEFAULT_DEMO, type DemoSettings } from "@/citizen/lib/sla";
import { getDemo, setDemo as persistDemo } from "@/citizen/lib/mock/store";

interface Prefs {
  lang: Lang;
  largeText: boolean;
  highContrast: boolean;
  lowBandwidth: boolean;
}

const DEFAULT_PREFS: Prefs = { lang: "en", largeText: false, highContrast: false, lowBandwidth: false };

interface Ctx {
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  t: (k: TKey, vars?: Record<string, string | number>) => string;
  /** Translate fixed content by its English text; falls back to the English. */
  tx: (english: string) => string;
  /** Locale for dates and numbers, e.g. "hi-IN". */
  locale: string;
  demo: DemoSettings;
  setDemo: (d: DemoSettings) => void;
}

const AppContext = createContext<Ctx | null>(null);

export function Providers({ children }: { children: ReactNode }) {
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [demo, setDemoState] = useState<DemoSettings>(DEFAULT_DEMO);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cs_prefs");
      if (saved) setPrefsState({ ...DEFAULT_PREFS, ...JSON.parse(saved) });
    } catch {
      /* ignore */
    }
    setDemoState(getDemo());
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = prefs.lang;
    root.dataset.largeText = String(prefs.largeText);
    root.dataset.contrast = prefs.highContrast ? "high" : "normal";
    root.dataset.lowBandwidth = String(prefs.lowBandwidth);
  }, [prefs]);

  const setPrefs = useCallback((p: Partial<Prefs>) => {
    setPrefsState((prev) => {
      const next = { ...prev, ...p };
      try {
        localStorage.setItem("cs_prefs", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const setDemo = useCallback((d: DemoSettings) => {
    persistDemo(d);
    setDemoState(d);
  }, []);

  const t = useCallback(
    (k: TKey, vars?: Record<string, string | number>) => format(DICT[prefs.lang][k] ?? DICT.en[k], vars),
    [prefs.lang],
  );
  const tx = useCallback((english: string) => CONTENT[prefs.lang][english] ?? english, [prefs.lang]);
  const locale = LANGS.find((l) => l.code === prefs.lang)?.locale ?? "en-IN";

  return <AppContext.Provider value={{ prefs, setPrefs, t, tx, locale, demo, setDemo }}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <Providers>");
  return ctx;
}
