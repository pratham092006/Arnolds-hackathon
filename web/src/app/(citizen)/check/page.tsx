"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, ImageUp, Flag, Loader2, Search, ShieldCheck } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { processEvidence, reportSuspect, scamCheck } from "@/citizen/lib/api";
import { ENTITY_LABEL } from "@/citizen/components/EntityEditor";
import type { Entity, ScamCheckResult, Verdict } from "@/citizen/lib/types";

const SAMPLES = [
  {
    label: "Job offer SMS",
    text: "Congratulations! You are selected for a part-time job. Earn Rs 3000 per day by liking YouTube videos. Pay Rs 499 registration fee to hrjobs.task@ybl and WhatsApp HR on 8123456790.",
  },
  {
    label: "KYC SMS",
    text: "Dear SBI customer, your account will be blocked today. Update KYC immediately: http://sbi-kyc-update.xyz/login",
  },
  { label: "A phone number", text: "7000012345" },
  { label: "A real website", text: "https://www.onlinesbi.sbi" },
];

const STYLE: Record<Verdict, { box: string; icon: React.ReactNode; title: string }> = {
  reported: { box: "bg-red-600 text-white", icon: <AlertOctagon size={28} />, title: "Reported scam" },
  suspicious: { box: "bg-saffron-500 text-white", icon: <AlertTriangle size={28} />, title: "Suspicious" },
  safe: { box: "bg-indiagreen-500 text-white", icon: <ShieldCheck size={28} />, title: "No reports found" },
};

const PILL: Record<Verdict, string> = {
  reported: "bg-red-100 text-red-800",
  suspicious: "bg-saffron-100 text-saffron-600",
  safe: "bg-green-100 text-green-800",
};

export default function CheckPage() {
  const { t } = useApp();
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
    await reportSuspect(e, input.slice(0, 500));
    setReported((p) => new Set(p).add(e.value));
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">{t("check_title")}</h1>
      <p className="mt-2 text-slate-600">{t("check_sub")}</p>

      <div className="mt-6 card p-4 sm:p-5 space-y-3">
        <label htmlFor="check-input" className="sr-only">Message, number, UPI ID or link</label>
        <textarea
          id="check-input"
          rows={5}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Paste the message here…"
          className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
        />
        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-slate-500 self-center">Try:</span>
          {SAMPLES.map((s) => (
            <button
              key={s.label}
              onClick={() => {
                setInput(s.text);
                run(s.text);
              }}
              className="rounded-full border border-slate-300 bg-white px-3 py-1 text-xs hover:border-navy-500"
            >
              {s.label}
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
            {ocr !== null ? `Reading screenshot… ${Math.round(ocr * 100)}%` : "Upload screenshot"}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" aria-label="Upload screenshot" onChange={(e) => onImage(e.target.files?.[0])} />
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
              <p className="text-xl font-bold">{STYLE[res.verdict].title}</p>
              <p className="mt-1 opacity-95">{res.summary}</p>
            </div>
          </div>

          {res.message_signals.length > 0 && (
            <div className="card p-5">
              <h2 className="font-semibold text-navy-900">Warning signs in the message</h2>
              <ul className="mt-2 space-y-1.5 text-sm">
                {res.message_signals.map((s) => (
                  <li key={s} className="flex gap-2">
                    <AlertTriangle size={16} className="text-saffron-600 shrink-0 mt-0.5" /> {s}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {res.checks.length > 0 && (
            <div className="card p-5">
              <h2 className="font-semibold text-navy-900">Every identifier we checked</h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {res.checks.map((c) => (
                  <li key={`${c.entity.type}:${c.entity.value}`} className="py-3 flex flex-col sm:flex-row sm:items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-slate-500">{ENTITY_LABEL[c.entity.type]}</p>
                      <p className="font-mono text-sm break-all">{c.entity.value}</p>
                      <ul className="mt-1 text-sm text-slate-600 space-y-0.5">
                        {c.reasons.map((r) => (
                          <li key={r}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${PILL[c.verdict]}`}>{c.verdict}</span>
                      {c.verdict !== "safe" &&
                        (reported.has(c.entity.value) ? (
                          <span className="text-xs text-indiagreen-600 flex items-center gap-1">
                            <CheckCircle2 size={14} /> Reported
                          </span>
                        ) : (
                          <button onClick={() => report(c.entity)} className="text-xs text-red-700 hover:underline flex items-center gap-1">
                            <Flag size={14} /> Report suspect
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
              <p className="flex-1 text-sm text-slate-700">Already lost money or shared an OTP? File a complaint now. Every minute counts.</p>
              <Link href="/report?lost=1" className="inline-flex justify-center rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 font-semibold">
                I lost money
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
