"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bot, CheckCircle2, ChevronLeft, FileText, Loader2, Pencil, Send, Sparkles, User } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { VoiceButton } from "@/citizen/components/VoiceButton";
import { GoldenHourBanner } from "@/citizen/components/GoldenHourBanner";
import { EvidenceUploader } from "@/citizen/components/EvidenceUploader";
import { EntityEditor, entityKey } from "@/citizen/components/EntityEditor";
import { classify, createComplaint, extractFromText } from "@/citizen/lib/api";
import { BANKS, CATEGORIES, FINANCIAL_CATEGORY, STATES } from "@/citizen/lib/categories";
import { isGoldenHour } from "@/citizen/lib/sla";
import { LANGS, type TKey } from "@/citizen/lib/i18n";
import type { Classification, Entity, EvidenceFile } from "@/citizen/lib/types";

type Step = "story" | "category" | "money" | "amount" | "bank" | "evidence" | "suspect" | "you" | "review";

interface Draft {
  story: string;
  classification: Classification | null;
  category: string;
  subcategory: string;
  lostMoney: boolean | null;
  amount: string;
  txnTime: string; // ISO
  bank: string;
  utr: string;
  evidence: EvidenceFile[];
  suspect: Entity[];
  name: string;
  phone: string;
  state: string;
  district: string;
  pincode: string;
}

const EMPTY: Draft = {
  story: "",
  classification: null,
  category: "",
  subcategory: "",
  lostMoney: null,
  amount: "",
  txnTime: "",
  bank: "",
  utr: "",
  evidence: [],
  suspect: [],
  name: "",
  phone: "",
  state: "Maharashtra",
  district: "Nashik",
  pincode: "",
};

const DRAFT_KEY = "cs_draft_v1";

function flowFor(d: Draft): Step[] {
  const s: Step[] = ["story", "category", "money"];
  if (d.lostMoney) s.push("amount", "bank");
  s.push("evidence", "suspect", "you", "review");
  return s;
}

function toLocalInput(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60_000).toISOString().slice(0, 16);
}

function qualityOf(d: Draft) {
  const items: { ok: boolean; pts: number; hint: TKey }[] = [
    { ok: d.story.trim().length >= 40, pts: 20, hint: "hint_story" },
    { ok: !!d.subcategory, pts: 10, hint: "hint_category" },
    { ok: d.suspect.some((s) => s.value.trim()), pts: 20, hint: "hint_suspect" },
    { ok: d.evidence.length > 0, pts: 15, hint: "hint_evidence" },
    { ok: /^[6-9]\d{9}$/.test(d.phone), pts: 10, hint: "hint_phone" },
  ];
  if (d.lostMoney) {
    items.push(
      { ok: Number(d.amount) > 0, pts: 10, hint: "hint_amount" },
      { ok: !!d.utr.trim(), pts: 15, hint: "hint_utr" },
    );
  }
  const total = items.reduce((a, b) => a + b.pts, 0);
  const got = items.filter((i) => i.ok).reduce((a, b) => a + b.pts, 0);
  return { score: Math.round((got / total) * 100), missing: items.filter((i) => !i.ok).map((i) => i.hint) };
}

function mergeEntities(a: Entity[], b: Entity[]) {
  const seen = new Set(a.map((e) => `${e.type}:${e.value.toLowerCase()}`));
  return [...a, ...b.filter((e) => !seen.has(`${e.type}:${e.value.toLowerCase()}`))];
}

export function ReportFlow() {
  const { t, tx, prefs, locale } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const [d, setD] = useState<Draft>(() => ({ ...EMPTY, lostMoney: params.get("lost") === "1" ? true : null }));
  const [step, setStep] = useState<Step>("story");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resume, setResume] = useState<{ d: Draft; step: Step } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const patch = (p: Partial<Draft>) => setD((prev) => ({ ...prev, ...p }));
  const flow = flowFor(d);
  const idx = flow.indexOf(step);
  const golden = d.lostMoney === true && isGoldenHour(d.txnTime || null, Number(d.amount) || 0);
  const quality = useMemo(() => qualityOf(d), [d]);
  const speechLang = LANGS.find((l) => l.code === prefs.lang)?.speech ?? "en-IN";

  // A6: save draft and offer to resume. (Server-side save against mobile + OTP comes with the API.)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved?.d?.story) setResume(saved);
      }
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    if (!d.story) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ d, step }));
    } catch {
      /* ignore */
    }
  }, [d, step]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [step]);

  function go(next: Step) {
    setError("");
    setStep(next);
  }
  function advance(from: Step, draft: Draft = d) {
    const f = flowFor(draft);
    go(f[f.indexOf(from) + 1]);
  }

  async function submitStory() {
    if (d.story.trim().length < 10) {
      setError(t("err_story_short"));
      return;
    }
    setBusy(true);
    try {
      const [c, ex] = await Promise.all([classify(d.story, prefs.lang), extractFromText(d.story)]);
      const fromStory = ex.entities.filter((e) => e.type !== "amount" && e.type !== "txn_id");
      const next: Draft = {
        ...d,
        classification: c,
        category: c.category,
        subcategory: c.subcategory,
        suspect: mergeEntities(d.suspect, fromStory),
        amount: d.amount || (ex.amount ? String(ex.amount) : ""),
        utr: d.utr || (ex.utr ?? ""),
        lostMoney: d.lostMoney ?? (c.category === FINANCIAL_CATEGORY && !!ex.amount ? true : d.lostMoney),
      };
      setD(next);
      go("category");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("err_analyse"));
    } finally {
      setBusy(false);
    }
  }

  function onEvidenceChange(files: EvidenceFile[]) {
    setD((prev) => {
      let suspect = prev.suspect;
      let { amount, utr, bank } = prev;
      for (const f of files) {
        const x = f.extracted;
        if (!x) continue;
        const ents = x.entities.filter((e) => e.type !== "amount" && e.type !== "txn_id" && e.value !== x.payer_vpa);
        suspect = mergeEntities(suspect, ents);
        if (!amount && x.amount) amount = String(x.amount);
        if (!utr && x.utr) utr = x.utr;
        if (!bank && x.bank) bank = x.bank;
      }
      return { ...prev, evidence: files, suspect, amount, utr, bank };
    });
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const c = await createComplaint({
        story: d.story,
        language: prefs.lang,
        category: d.category,
        subcategory: d.subcategory,
        ai_confidence: d.classification?.confidence ?? 0,
        amount_lost: d.lostMoney ? Number(d.amount) || 0 : 0,
        txn_time: d.lostMoney && d.txnTime ? d.txnTime : null,
        bank: d.bank,
        utr: d.utr,
        suspect: d.suspect.filter((s) => s.value.trim()),
        evidence: d.evidence,
        citizen: { name: d.name, phone: d.phone, state: d.state, district: d.district, pincode: d.pincode },
      });
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      router.push(`/track/${c.ack_no}?new=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("err_submit"));
      setBusy(false);
    }
  }

  // ---- Answer summaries for completed steps (shown as the user's chat bubble) ----
  function answerFor(s: Step): ReactNode {
    switch (s) {
      case "story":
        return d.story;
      case "category":
        return `${tx(d.subcategory)} (${tx(d.category)})`;
      case "money":
        return d.lostMoney ? t("yes") : t("no");
      case "amount":
        return `₹${Number(d.amount || 0).toLocaleString("en-IN")} · ${d.txnTime ? new Date(d.txnTime).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) : t("time_not_given")}`;
      case "bank":
        return [d.bank ? tx(d.bank) : t("bank_not_given"), d.utr && `UTR ${d.utr}`].filter(Boolean).join(" · ");
      case "evidence":
        return d.evidence.length ? t("files_uploaded", { n: d.evidence.length }) : t("no_files");
      case "suspect":
        return d.suspect.filter((x) => x.value).map((x) => `${t(entityKey(x.type))}: ${x.value}`).join(", ") || t("none");
      case "you":
        return `${d.name || t("name_not_given")} · ${d.phone} · ${d.district}, ${d.state}`;
      default:
        return null;
    }
  }

  const questions: Record<Step, string> = {
    story: t("q_what_happened"),
    category: t("ai_thinks"),
    money: t("q_lost_money"),
    amount: t("q_amount"),
    bank: t("q_bank"),
    evidence: t("q_evidence"),
    suspect: t("q_suspect"),
    you: t("q_you"),
    review: t("review_title"),
  };

  const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 font-semibold disabled:opacity-50";
  const primary = `${btn} bg-navy-700 hover:bg-navy-800 text-white`;
  const ghost = `${btn} border border-slate-300 bg-white hover:bg-slate-50 text-slate-700`;
  const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5";

  function renderInput(s: Step): ReactNode {
    switch (s) {
      case "story":
        return (
          <div className="space-y-3">
            <textarea
              autoFocus
              rows={5}
              value={d.story}
              onChange={(e) => patch({ story: e.target.value })}
              placeholder={t("story_placeholder")}
              className={input}
              aria-label={questions.story}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <VoiceButton
                defaultLang={speechLang}
                listeningLabel={t("listening")}
                onText={(txt) => setD((p) => ({ ...p, story: p.story ? `${p.story} ${txt}` : txt }))}
              />
              <button onClick={submitStory} disabled={busy} className={primary}>
                {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />} {t("next")}
              </button>
            </div>
          </div>
        );

      case "category": {
        const c = d.classification;
        const subs = CATEGORIES[d.category] ?? [];
        return (
          <div className="space-y-3">
            {c && (
              <div className="rounded-xl bg-navy-50 border border-navy-100 p-4">
                <p className="flex items-center gap-2 text-sm text-navy-700">
                  <Sparkles size={16} aria-hidden /> {t("ai_suggestion")}
                </p>
                <p className="mt-1 text-lg font-semibold text-navy-900">{tx(c.subcategory)}</p>
                <p className="text-sm text-slate-600">{tx(c.category)}</p>
                <div className="mt-3 flex items-center gap-2">
                  <div className="h-2 flex-1 rounded-full bg-white overflow-hidden" aria-hidden>
                    <div
                      className={`h-full ${c.confidence >= 0.75 ? "bg-indiagreen-500" : c.confidence >= 0.5 ? "bg-saffron-500" : "bg-red-500"}`}
                      style={{ width: `${c.confidence * 100}%` }}
                    />
                  </div>
                  <span className="text-sm font-medium tabular-nums">
                    {Math.round(c.confidence * 100)}% {t("confidence")}
                  </span>
                </div>
                {c.reasons.length > 0 && <p className="mt-2 text-xs text-slate-600">{t("why")}: {c.reasons.join(" · ")}</p>}
              </div>
            )}
            <details className="rounded-xl border border-slate-200 bg-white p-3" open={!c || c.confidence < 0.5}>
              <summary className="cursor-pointer text-sm font-medium text-navy-700 flex items-center gap-1">
                <Pencil size={14} aria-hidden /> {t("change")}
              </summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <select
                  aria-label={t("category")}
                  value={d.category}
                  onChange={(e) => patch({ category: e.target.value, subcategory: CATEGORIES[e.target.value][0] })}
                  className={input}
                >
                  {Object.keys(CATEGORIES).map((k) => (
                    <option key={k} value={k}>
                      {tx(k)}
                    </option>
                  ))}
                </select>
                <select aria-label={t("subcategory")} value={d.subcategory} onChange={(e) => patch({ subcategory: e.target.value })} className={input}>
                  {subs.map((k) => (
                    <option key={k} value={k}>
                      {tx(k)}
                    </option>
                  ))}
                </select>
              </div>
            </details>
            <div className="flex justify-end">
              <button onClick={() => advance("category")} className={primary}>
                <CheckCircle2 size={18} /> {t("looks_right")}
              </button>
            </div>
          </div>
        );
      }

      case "money":
        return (
          <div className="flex gap-3">
            <button
              onClick={() => {
                const next = { ...d, lostMoney: true };
                setD(next);
                advance("money", next);
              }}
              className={`${btn} flex-1 bg-red-600 hover:bg-red-700 text-white`}
            >
              {t("yes")}
            </button>
            <button
              onClick={() => {
                const next = { ...d, lostMoney: false };
                setD(next);
                advance("money", next);
              }}
              className={`${ghost} flex-1`}
            >
              {t("no")}
            </button>
          </div>
        );

      case "amount": {
        const chips: [string, number][] = [
          [t("chip_now"), 5],
          [t("chip_hour"), 40],
          [t("chip_hours"), 4 * 60],
          [t("chip_yesterday"), 26 * 60],
        ];
        return (
          <div className="space-y-3">
            <label className="block">
              <span className="text-sm font-medium">{t("amount_lost")}</span>
              <input
                inputMode="numeric"
                value={d.amount}
                onChange={(e) => patch({ amount: e.target.value.replace(/[^\d.]/g, "") })}
                placeholder="40000"
                className={`${input} mt-1 text-lg`}
              />
            </label>
            <div>
              <span className="text-sm font-medium">{t("when_money_left")}</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {chips.map(([label, mins]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => patch({ txnTime: new Date(Date.now() - mins * 60_000).toISOString() })}
                    className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm hover:border-navy-500"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="datetime-local"
                aria-label={t("txn_datetime")}
                value={toLocalInput(d.txnTime)}
                max={toLocalInput(new Date().toISOString())}
                onChange={(e) => patch({ txnTime: e.target.value ? new Date(e.target.value).toISOString() : "" })}
                className={`${input} mt-2`}
              />
            </div>
            <div className="flex justify-end">
              <button onClick={() => advance("amount")} disabled={!(Number(d.amount) > 0) || !d.txnTime} className={primary}>
                {t("next")}
              </button>
            </div>
          </div>
        );
      }

      case "bank":
        return (
          <div className="space-y-3">
            <select aria-label={t("step_bank")} value={d.bank} onChange={(e) => patch({ bank: e.target.value })} className={input}>
              <option value="">{t("select_bank")}</option>
              {BANKS.map((b) => (
                <option key={b} value={b}>
                  {tx(b)}
                </option>
              ))}
            </select>
            <label className="block">
              <span className="text-sm font-medium">{t("utr_optional")}</span>
              <input value={d.utr} onChange={(e) => patch({ utr: e.target.value.toUpperCase() })} placeholder="e.g. 433812765409" className={`${input} mt-1 font-mono`} />
              <span className="text-xs text-slate-600">{t("utr_help")}</span>
            </label>
            <div className="flex justify-end">
              <button onClick={() => advance("bank")} className={primary}>
                {t("next")}
              </button>
            </div>
          </div>
        );

      case "evidence":
        return (
          <div className="space-y-3">
            <EvidenceUploader files={d.evidence} onChange={onEvidenceChange} />
            <div className="flex justify-end gap-2">
              {d.evidence.length === 0 && (
                <button onClick={() => advance("evidence")} className={ghost}>
                  {t("skip")}
                </button>
              )}
              {d.evidence.length > 0 && (
                <button onClick={() => advance("evidence")} className={primary}>
                  {t("next")}
                </button>
              )}
            </div>
          </div>
        );

      case "suspect":
        return (
          <div className="space-y-3">
            <EntityEditor value={d.suspect} onChange={(v) => patch({ suspect: v })} />
            {d.lostMoney && (
              <label className="block">
                <span className="text-sm font-medium">{t("ent_txn_id")}</span>
                <input value={d.utr} onChange={(e) => patch({ utr: e.target.value.toUpperCase() })} className={`${input} mt-1 font-mono`} />
              </label>
            )}
            <div className="flex justify-end">
              <button onClick={() => advance("suspect")} className={primary}>
                {t("next")}
              </button>
            </div>
          </div>
        );

      case "you":
        return (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!/^[6-9]\d{9}$/.test(d.phone)) {
                setError(t("err_mobile"));
                return;
              }
              advance("you");
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium">{t("full_name")}</span>
                <input value={d.name} onChange={(e) => patch({ name: e.target.value })} autoComplete="name" className={`${input} mt-1`} />
              </label>
              <label className="block">
                <span className="text-sm font-medium">{t("mobile")}</span>
                <input
                  value={d.phone}
                  onChange={(e) => patch({ phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder={t("mobile_placeholder")}
                  className={`${input} mt-1`}
                  required
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">{t("state")}</span>
                <select value={d.state} onChange={(e) => patch({ state: e.target.value, district: STATES[e.target.value][0] })} className={`${input} mt-1`}>
                  {Object.keys(STATES).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-medium">{t("district")}</span>
                <select value={d.district} onChange={(e) => patch({ district: e.target.value })} className={`${input} mt-1`}>
                  {(STATES[d.state] ?? []).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-medium">{t("pincode")}</span>
                <input
                  value={d.pincode ?? ""}
                  onChange={(e) => patch({ pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  pattern="[1-9][0-9]{5}"
                  placeholder="422001"
                  className={`${input} mt-1`}
                />
                <span className="mt-1 block text-xs text-slate-600">{t("pincode_hint")}</span>
              </label>
            </div>
            <p className="text-xs text-slate-600">{t("otp_note")}</p>
            <div className="flex justify-end">
              <button type="submit" className={primary}>
                {t("next")}
              </button>
            </div>
          </form>
        );

      case "review":
        return (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <p className="font-semibold">{t("complaint_strength")}</p>
                <p className={`text-2xl font-bold tabular-nums ${quality.score >= 80 ? "text-indiagreen-600" : quality.score >= 50 ? "text-saffron-600" : "text-red-600"}`}>
                  {quality.score}%
                </p>
              </div>
              <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                <div
                  className={`h-full ${quality.score >= 80 ? "bg-indiagreen-500" : quality.score >= 50 ? "bg-saffron-500" : "bg-red-500"}`}
                  style={{ width: `${quality.score}%` }}
                />
              </div>
              {quality.missing.length > 0 ? (
                <ul className="mt-3 space-y-1 text-sm text-slate-600">
                  {quality.missing.map((m) => (
                    <li key={m}>• {t(m)}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-indiagreen-600">{t("all_good")}</p>
              )}
            </div>
            <dl className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 text-sm">
              {flow
                .filter((s) => s !== "review")
                .map((s) => (
                  <div key={s} className="p-3 flex gap-3">
                    <dt className="w-28 shrink-0 text-slate-600">{t(`step_${s}` as TKey)}</dt>
                    <dd className="flex-1 min-w-0 break-words">{answerFor(s)}</dd>
                    <button onClick={() => go(s)} className="text-navy-700 hover:underline text-xs shrink-0">
                      {t("edit")}
                    </button>
                  </div>
                ))}
            </dl>
            <label className="flex items-start gap-2 text-sm text-slate-600">
              <input type="checkbox" defaultChecked className="mt-1" />
              {t("confirm_true")}
            </label>
            <button onClick={submit} disabled={busy} className={`${primary} w-full text-lg ${golden ? "bg-red-600 hover:bg-red-700" : ""}`}>
              {busy ? <Loader2 className="animate-spin" /> : <Send size={18} />}
              {golden ? t("submit_alert_bank") : t("submit")}
            </button>
          </div>
        );
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      <div className="page-intro mb-5 items-center">
        <span className="page-intro-icon"><FileText size={21} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-bold tracking-tight text-portal-ink sm:text-2xl">{t("card_report_title")}</h1>
            <span className="text-sm font-semibold tabular-nums text-indigo-900">{idx + 1} / {flow.length}</span>
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-indigo-200" aria-hidden>
            <div className="h-full rounded-full bg-portal-blue transition-all" style={{ width: `${((idx + 1) / flow.length) * 100}%` }} />
          </div>
        </div>
      </div>

      {resume && step === "story" && !d.story && (
        <div className="card p-4 mb-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="flex-1 text-sm">{t("resume_prompt")}</p>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setD(resume.d);
                setStep(resume.step);
                setResume(null);
              }}
              className="rounded-lg bg-navy-700 text-white px-3 py-2 text-sm font-semibold"
            >
              {t("resume")}
            </button>
            <button
              onClick={() => {
                localStorage.removeItem(DRAFT_KEY);
                setResume(null);
              }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {t("start_new")}
            </button>
          </div>
        </div>
      )}

      {golden && d.txnTime && (
        <div className="mb-6 sticky top-20 z-30">
          <GoldenHourBanner txnTime={d.txnTime} />
        </div>
      )}

      <ol className="space-y-5" aria-live="polite">
        {flow.slice(0, idx).map((s) => (
          <li key={s} className="space-y-2">
            <BotBubble>{questions[s]}</BotBubble>
            <div className="flex justify-end gap-2 items-end">
              <button onClick={() => go(s)} className="text-xs text-slate-500 hover:text-navy-700" aria-label={`${t("edit_answer")}: ${questions[s]}`}>
                <Pencil size={12} />
              </button>
              <div className="bubble-in max-w-[85%] rounded-2xl rounded-br-sm bg-navy-700 text-white px-4 py-2.5 text-sm whitespace-pre-wrap break-words">
                {answerFor(s)}
              </div>
              <span className="grid place-items-center h-8 w-8 rounded-full bg-slate-200 text-slate-600 shrink-0" aria-hidden>
                <User size={16} />
              </span>
            </div>
          </li>
        ))}
        <li className="space-y-3">
          <BotBubble>{questions[step]}</BotBubble>
          <div className="card p-4 shadow-sm bubble-in">{renderInput(step)}</div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </li>
      </ol>

      {idx > 0 && (
        <button onClick={() => go(flow[idx - 1])} className="mt-4 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-navy-700">
          <ChevronLeft size={16} /> {t("back")}
        </button>
      )}
      <div ref={bottomRef} />
    </div>
  );
}

function BotBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-end gap-2">
      <span className="grid place-items-center h-8 w-8 rounded-full bg-navy-800 text-white shrink-0" aria-hidden>
        <Bot size={16} />
      </span>
      <div className="bubble-in max-w-[85%] rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-4 py-2.5 text-[15px] text-slate-800">
        {children}
      </div>
    </div>
  );
}
