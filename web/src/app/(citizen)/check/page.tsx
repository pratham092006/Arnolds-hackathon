"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, ImageUp, Flag, Loader2, Search, ShieldCheck, Sparkles } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { processEvidence, reportSuspect, scamCheck } from "@/citizen/lib/api";
import { entityKey } from "@/citizen/components/EntityEditor";
import type { AiCheck, Entity, ScamCheckResult, Verdict } from "@/citizen/lib/types";
import type { TKey } from "@/citizen/lib/i18n";

const SAMPLES: { label: TKey; text: string }[] = [
  {
    label: "sample_job",
    text: "Congratulations! You are selected for a part-time job. Earn Rs 3000 per day by liking YouTube videos. Pay Rs 499 registration fee to hrjobs.task@ybl and WhatsApp HR on 8123456790.",
  },
  {
    label: "sample_kyc",
    text: "Dear SBI customer, your account will be blocked today. Update KYC immediately: http://sbi-kyc-update.xyz/login",
  },
  { label: "sample_phone", text: "7000012345" },
  { label: "sample_site", text: "https://www.onlinesbi.sbi" },
];

const STYLE: Record<Verdict, { box: string; icon: React.ReactNode; title: TKey }> = {
  reported: { box: "bg-red-600 text-white", icon: <AlertOctagon size={28} />, title: "verdict_reported" },
  suspicious: { box: "bg-saffron-500 text-navy-900", icon: <AlertTriangle size={28} />, title: "verdict_suspicious" },
  safe: { box: "bg-indiagreen-500 text-white", icon: <ShieldCheck size={28} />, title: "verdict_safe" },
};

/** Verdict summary built on the client so it follows the chosen language. */
function summaryOf(res: ScamCheckResult, t: (k: TKey, v?: Record<string, string | number>) => string): string {
  if (res.verdict === "reported") {
    const top = [...res.checks].filter((c) => c.verdict === "reported").sort((a, b) => b.report_count - a.report_count)[0];
    const what: TKey = top.entity.type === "upi" ? "what_upi" : top.entity.type === "phone" ? "what_phone" : top.entity.type === "url" ? "what_url" : "what_other";
    return t("sum_reported", { what: t(what), n: top.report_count });
  }
  if (res.verdict === "suspicious") return t("sum_suspicious");
  if (!res.checks.length && !res.message_signals.length) return t("sum_nothing");
  return t("sum_safe");
}

const RISK_PILL: Record<AiCheck["risk"], string> = {
  low: "bg-green-100 text-green-800",
  medium: "bg-saffron-100 text-saffron-600",
  high: "bg-red-100 text-red-800",
};

/** "gemma3:12b" -> "Gemma 3 (12B)"; "claude" -> "Claude". */
function modelName(model: string): string {
  if (model === "claude") return "Claude";
  const [name, size] = model.split(":");
  const pretty = name.replace(/^([a-z]+)(\d.*)?$/, (_, n: string, v?: string) =>
    n.charAt(0).toUpperCase() + n.slice(1) + (v ? ` ${v}` : ""));
  return size ? `${pretty} (${size.toUpperCase()})` : pretty;
}

const PILL: Record<Verdict, string> = {
  reported: "bg-red-100 text-red-800",
  suspicious: "bg-saffron-100 text-saffron-600",
  safe: "bg-green-100 text-green-800",
};

export default function CheckPage() {
  const { t, tx } = useApp();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [ocr, setOcr] = useState<number | null>(null);
  const [res, setRes] = useState<ScamCheckResult | null>(null);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  async function run(text = input) {
    if (!text.trim()) return;
    setBusy(true);
    try {
      setRes(await scamCheck(text));
    } finally {
      setBusy(false);
    }
  }

  async function onImage(f: File | undefined) {
    if (!f) return;
    setOcr(0);
    try {
      const ev = await processEvidence(f, (p) => setOcr(p));
      const text = ev.extracted?.raw_text ?? "";
      setInput(text);
      if (text) await run(text);
    } finally {
      setOcr(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function report(e: Entity) {
    try {
      await reportSuspect(e, input.slice(0, 500));
      setReported((p) => new Set(p).add(e.value));
    } catch {
      /* rate-limited or offline: leave the button so they can retry */
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">{t("check_title")}</h1>
      <p className="mt-2 text-slate-600">{t("check_sub")}</p>

      <div className="mt-6 card p-4 sm:p-5 space-y-3">
        <label htmlFor="check-input" className="sr-only">{t("check_sub")}</label>
        <textarea
          id="check-input"
          rows={5}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("paste_here")}
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-slate-600 self-center">{t("try")}</span>
          {SAMPLES.map((s) => (
            <button
              key={s.label}
              onClick={() => {
                setInput(s.text);
                run(s.text);
              }}
              className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs hover:border-navy-500"
            >
              {t(s.label)}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 justify-end">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={ocr !== null}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-medium hover:bg-slate-50"
          >
            {ocr !== null ? <Loader2 size={18} className="animate-spin" /> : <ImageUp size={18} />}
            {ocr !== null ? t("reading_screenshot", { p: Math.round(ocr * 100) }) : t("upload_screenshot")}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" aria-label={t("upload_screenshot")} onChange={(e) => onImage(e.target.files?.[0])} />
          <button
            onClick={() => run()}
            disabled={busy || !input.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white px-5 py-2.5 font-semibold disabled:opacity-50"
          >
            {busy ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />} {t("check_btn")}
          </button>
        </div>
      </div>

      {res && (
        <section className="mt-6 space-y-4" aria-live="polite">
          <div className={`rounded-2xl p-5 flex gap-4 items-start ${STYLE[res.verdict].box}`}>
            {STYLE[res.verdict].icon}
            <div>
              <p className="text-xl font-bold">{t(STYLE[res.verdict].title)}</p>
              <p className="mt-1">{summaryOf(res, t)}</p>
            </div>
          </div>

          {res.ai ? (
            <div className="card p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-navy-900 flex items-center gap-2">
                  <Sparkles size={18} className="text-navy-700" /> {t("ai_title")}
                </h2>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${RISK_PILL[res.ai.risk]}`}>
                  {t(`ai_risk_${res.ai.risk}` as TKey)}
                </span>
              </div>
              <p className="mt-2 text-slate-800">{res.ai.explanation}</p>
              <p className="mt-2 text-xs text-slate-500">
                {res.ai.model === "cache"
                  ? t("ai_cache")
                  : t(res.ai.model === "claude" ? "ai_cloud" : "ai_local", { model: modelName(res.ai.model) })}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">{t("ai_off")}</p>
          )}

          {res.message_signals.length > 0 && (
            <div className="card p-5">
              <h2 className="font-semibold text-navy-900">{t("warning_signs")}</h2>
              <ul className="mt-2 space-y-1.5 text-sm">
                {res.message_signals.map((s) => (
                  <li key={s} className="flex gap-2">
                    <AlertTriangle size={16} className="text-saffron-600 shrink-0 mt-0.5" /> {tx(s)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {res.checks.length > 0 && (
            <div className="card p-5">
              <h2 className="font-semibold text-navy-900">{t("identifiers_checked")}</h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {res.checks.map((c) => (
                  <li key={`${c.entity.type}:${c.entity.value}`} className="py-3 flex flex-col sm:flex-row sm:items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-slate-600">{t(entityKey(c.entity.type))}</p>
                      <p className="font-mono text-sm break-all">{c.entity.value}</p>
                      <ul className="mt-1 text-sm text-slate-600 space-y-0.5">
                        {c.reasons.map((r) => (
                          <li key={r}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[c.verdict]}`}>{t(`v_${c.verdict}` as TKey)}</span>
                      {(c.verdict !== "safe" || res.verdict !== "safe") &&
                        (reported.has(c.entity.value) ? (
                          <span className="text-xs text-indiagreen-600 flex items-center gap-1">
                            <CheckCircle2 size={14} /> {t("reported_done")}
                          </span>
                        ) : (
                          <button onClick={() => report(c.entity)} className="text-xs text-red-700 hover:underline flex items-center gap-1">
                            <Flag size={14} /> {t("report_suspect")}
                          </button>
                        ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {res.verdict !== "safe" && (
            <div className="card p-5 flex flex-col sm:flex-row sm:items-center gap-3">
              <p className="flex-1 text-sm text-slate-700">{t("lost_cta")}</p>
              <Link href="/report?lost=1" className="inline-flex justify-center rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 font-semibold">
                {t("card_lost_title")}
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
