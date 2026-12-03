"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  AlertTriangle, ArrowUpCircle, Bell, Building2, CheckCircle2, Circle, Copy, Fingerprint, Landmark,
  Lightbulb, Loader2, MessageSquare, Phone, PhoneCall, ShieldCheck, Siren, Star, Timer, XCircle,
} from "lucide-react";
import { canCitizenEscalate, getComplaint, getFeedback, getNotifications, provideInfo, requestCallback, requestEscalation, submitFeedback, USING_MOCK } from "@/citizen/lib/api";
import { formatDuration, LADDER } from "@/citizen/lib/sla";
import { PREVENTION_TIPS } from "@/citizen/lib/categories";
import { entityKey } from "@/citizen/components/EntityEditor";
import type { CaseEvent, Complaint, Notification, Status } from "@/citizen/lib/types";
import { useApp } from "@/citizen/components/Providers";
import type { TKey } from "@/citizen/lib/i18n";

const STAGES: { key: Status; label: TKey }[] = [
  { key: "submitted", label: "stage_submitted" },
  { key: "assigned", label: "stage_assigned" },
  { key: "under_investigation", label: "stage_under_investigation" },
  { key: "action_taken", label: "stage_action_taken" },
  { key: "closed", label: "stage_closed" },
];

const SAFETY = [
  "Block your debit/credit card in your bank app or by calling the bank",
  "Change your UPI PIN and net-banking password",
  "Uninstall any app the caller asked you to install (AnyDesk, TeamViewer, APKs)",
  "Report a lost or misused SIM, and check connections in your name, on Sanchar Saathi",
  "Keep your phone switched on: 1930 or the bank may call you",
  "Don't delete SMS, call logs or chats. They are evidence.",
];

function eventIcon(e: CaseEvent) {
  switch (e.action_code) {
    case "escalated":
    case "citizen_escalation":
      return <ArrowUpCircle size={16} className="text-red-600" />;
    case "sla_warning":
      return <AlertTriangle size={16} className="text-saffron-600" />;
    case "bank_hold_requested":
    case "bank_hold_placed":
      return <Landmark size={16} className="text-indiagreen-600" />;
    case "info_requested":
      return <PhoneCall size={16} className="text-navy-600" />;
    default:
      return <CheckCircle2 size={16} className="text-navy-600" />;
  }
}

export function CaseTracker() {
  const { t, tx, locale } = useApp();
  const { ack } = useParams<{ ack: string }>();
  const isNew = useSearchParams().get("new") === "1";
  const [c, setC] = useState<Complaint | null | undefined>(undefined);
  const [notes, setNotes] = useState<Notification[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [escOpen, setEscOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [checked, setChecked] = useState<boolean[]>(() => SAFETY.map(() => false));
  const [fb, setFb] = useState<{ rating: number; review: boolean } | null>(null);
  const [stars, setStars] = useState(0);
  const [fbComment, setFbComment] = useState("");
  const [fbErr, setFbErr] = useState("");
  const [infoText, setInfoText] = useState("");
  const [infoErr, setInfoErr] = useState("");

  useEffect(() => setFb(getFeedback(ack)), [ack]);

  const refresh = useCallback(async () => {
    const x = await getComplaint(ack);
    setC(x);
    if (x) setNotes(await getNotifications(x.ack_no));
  }, [ack]);

  // The mock runs the escalation engine on every read, so poll fast; the real API is polled gently.
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, USING_MOCK ? 1000 : 5000);
    return () => clearInterval(id);
  }, [refresh]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (c === undefined)
    return (
      <div className="grid place-items-center py-24 text-slate-600">
        <Loader2 className="animate-spin" />
      </div>
    );
  if (c === null)
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-lg font-semibold">{t("not_found", { ack })}</p>
        <Link href="/track" className="mt-4 inline-block text-navy-700 underline">{t("try_another")}</Link>
      </div>
    );

  const start = new Date(c.sla_started_at).getTime();
  const due = new Date(c.sla_due_at).getTime();
  const left = due - now;
  const frac = Math.min(1, Math.max(0, (now - start) / (due - start)));
  const monitoring = c.level === 4;
  const stageIdx = STAGES.findIndex((s) => s.key === c.status);
  const escalations = c.events.filter((e) => e.action_code === "escalated" || e.action_code === "citizen_escalation");
  const esc = canCitizenEscalate(c);
  const tips = PREVENTION_TIPS[c.subcategory] ?? PREVENTION_TIPS.default;

  async function doEscalate() {
    if (reason.trim().length < 5) {
      setErr(t("esc_reason_short"));
      return;
    }
    setBusy(true);
    setErr("");
    try {
      setC(await requestEscalation(c!.ack_no, reason.trim()));
      setEscOpen(false);
      setReason("");
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("esc_failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10 space-y-6">
      {isNew && (
        <div className="card border-green-200 bg-green-50 p-4 sm:p-5 flex gap-3" role="status">
          <CheckCircle2 className="text-indiagreen-600 shrink-0" />
          <div>
            <p className="font-semibold text-green-900">{t("registered_title")}</p>
            <p className="text-sm text-green-900">{t("registered_body")}</p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">{t("ack_label")}</p>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold font-mono text-navy-900">{c.ack_no}</h1>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(c.ack_no);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label={t("copy_ack")}
            >
              {copied ? <CheckCircle2 size={18} className="text-indiagreen-600" /> : <Copy size={18} />}
            </button>
          </div>
          <p className="text-slate-600 mt-1">
            {tx(c.subcategory)} · {t("filed_on", { date: new Date(c.created_at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) })}
          </p>
        </div>
        {c.golden_hour && (
          <span className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full bg-red-600 text-white px-3 py-1.5 text-sm font-semibold">
            <Siren size={16} /> {t("gh_priority")}
          </span>
        )}
      </div>

      {/* Officer asked for more information: the SLA clock is paused until the citizen replies */}
      {c.info_request && (
        <section className="card border-saffron-500 bg-saffron-50 p-5" aria-labelledby="info-h" role="alert">
          <h2 id="info-h" className="font-semibold text-navy-900 flex items-center gap-2">
            <MessageSquare size={18} aria-hidden /> {t("info_title")}
          </h2>
          <p className="mt-2 rounded-xl bg-white border border-saffron-100 p-3 text-slate-800 whitespace-pre-wrap">{c.info_request}</p>
          <p className="mt-2 text-xs text-slate-600">{t("info_paused")}</p>
          <textarea
            rows={3}
            value={infoText}
            onChange={(e) => setInfoText(e.target.value)}
            placeholder={t("info_reply_ph")}
            aria-label={t("info_reply_ph")}
            className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
          />
          {infoErr && <p className="text-sm text-red-700">{infoErr}</p>}
          <button
            disabled={busy}
            onClick={async () => {
              if (infoText.trim().length < 3) {
                setInfoErr(t("info_short"));
                return;
              }
              setBusy(true);
              setInfoErr("");
              try {
                setC(await provideInfo(c.ack_no, infoText.trim()));
                setInfoText("");
                refresh();
              } catch (e) {
                setInfoErr(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
            className="mt-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white px-4 py-2 font-semibold disabled:opacity-40"
          >
            {t("info_send")}
          </button>
        </section>
      )}

      {/* Stage stepper (D1) */}
      <ol className="card p-4 grid grid-cols-5 gap-1" aria-label="Complaint progress">
        {STAGES.map((s, i) => {
          const done = i <= stageIdx;
          return (
            <li key={s.key} className="flex flex-col items-center text-center gap-1.5" aria-current={i === stageIdx ? "step" : undefined}>
              <span className={`grid place-items-center h-8 w-8 rounded-full ${done ? "bg-navy-700 text-white" : "bg-slate-100 text-slate-500"}`}>
                {done ? <CheckCircle2 size={16} /> : <Circle size={14} />}
              </span>
              <span className={`text-[11px] sm:text-xs leading-tight ${done ? "text-navy-900 font-medium" : "text-slate-500"}`}>{t(s.label)}</span>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3 space-y-6">
          {/* Owner + SLA countdown (D2) */}
          <section className={`card p-5 ${!monitoring && !c.paused && c.status !== "closed" && frac >= 0.8 ? "border-red-300" : ""}`} aria-labelledby="owner-h">
            <div className="flex items-start gap-3">
              <span className="grid place-items-center h-11 w-11 rounded-xl bg-navy-50 text-navy-700 shrink-0">
                <Building2 size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-slate-600">{t("currently_with", { level: LADDER[c.level].short })}</p>
                <h2 id="owner-h" className="text-lg font-semibold text-navy-900">{c.owner}</h2>
              </div>
            </div>
            {c.status === "closed" ? (
              <p className="mt-4 text-sm text-slate-600 flex items-center gap-1.5">
                <CheckCircle2 size={16} className="text-indiagreen-600" aria-hidden /> {t("esc_closed")}
              </p>
            ) : monitoring ? (
              <p className="mt-4 text-sm text-slate-600">{t("monitoring_note")}</p>
            ) : c.paused ? (
              <p className="mt-4 text-sm text-slate-700 flex items-center gap-1.5">
                <Timer size={16} aria-hidden /> {t("info_paused")}
              </p>
            ) : (
              <div className="mt-4">
                <div className="flex items-end justify-between">
                  <p className="text-sm text-slate-600 flex items-center gap-1.5">
                    <Timer size={16} /> {t("time_left")}
                  </p>
                  <p className={`text-2xl font-bold tabular-nums ${frac >= 0.8 ? "text-red-600" : frac >= 0.5 ? "text-saffron-600" : "text-navy-900"}`} aria-live="off">
                    {left > 0 ? formatDuration(left) : t("escalating")}
                  </p>
                </div>
                <div className="mt-2 h-3 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={Math.round(frac * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Response time used">
                  <div className={`h-full transition-all ${frac >= 0.8 ? "bg-red-500" : frac >= 0.5 ? "bg-saffron-500" : "bg-navy-600"}`} style={{ width: `${frac * 100}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {t("no_action_by", { date: new Date(due).toLocaleString(locale, { dateStyle: "medium", timeStyle: "medium" }), breach: tx(LADDER[c.level].onBreach) })}
                </p>
              </div>
            )}

            {/* Escalation ladder */}
            <ol className="mt-5 flex items-stretch gap-1" aria-label={t("escalation_ladder")}>
              {LADDER.map((l) => {
                const state = l.level < c.level ? "past" : l.level === c.level ? "now" : "next";
                return (
                  <li
                    key={l.level}
                    className={`flex-1 rounded-lg px-1.5 py-2 text-center text-[10px] sm:text-xs leading-tight ${
                      state === "now" ? "bg-navy-700 text-white font-semibold" : state === "past" ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-500"
                    }`}
                    title={tx(l.owner)}
                  >
                    <span className="block font-bold">{l.short}</span>
                    {l.level === 4 ? "I4C" : tx(l.owner).split(" (")[0]}
                  </li>
                );
              })}
            </ol>

            {/* Citizen escalation (D5) */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              {!escOpen ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <button
                    onClick={() => setEscOpen(true)}
                    disabled={!esc.ok}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-red-600 text-red-700 px-4 py-2 font-semibold hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ArrowUpCircle size={18} /> {t("request_escalation")}
                  </button>
                  {!esc.ok && <p className="text-xs text-slate-600">{esc.code ? t(`esc_${esc.code}` as TKey) : esc.reason}</p>}
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-sm font-medium" htmlFor="esc-reason">
                    {t("esc_why", { owner: tx(LADDER[Math.min(4, c.level + 1)].owner) })}
                  </label>
                  <textarea
                    id="esc-reason"
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={t("esc_placeholder")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                  {err && <p className="text-sm text-red-700">{err}</p>}
                  <div className="flex gap-2">
                    <button onClick={doEscalate} disabled={busy} className="rounded-xl bg-red-600 text-white px-4 py-2 font-semibold hover:bg-red-700">
                      {busy ? t("escalating") : t("esc_now")}
                    </button>
                    <button onClick={() => setEscOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2">
                      {t("cancel")}
                    </button>
                  </div>
                  <p className="text-xs text-slate-600">{t("esc_once")}</p>
                </div>
              )}
            </div>
          </section>

          {/* Golden Hour actions (B2, B3) */}
          {c.golden_hour && (
            <section className="card p-5 border-red-200" aria-labelledby="gh-h">
              <h2 id="gh-h" className="font-semibold text-red-700 flex items-center gap-2">
                <Siren size={18} /> {t("gh_actions")}
              </h2>
              {c.bank_hold && (
                <div className="mt-4">
                  <p className="text-sm text-slate-600">
                    {t("bank_hold_req")} · ₹{c.bank_hold.amount.toLocaleString("en-IN")} · {c.bank_hold.bank}
                    {c.bank_hold.utr && <> · UTR <span className="font-mono">{c.bank_hold.utr}</span></>}
                  </p>
                  {c.bank_hold.status === "rejected" ? (
                    <p className="mt-3 rounded-xl bg-red-50 text-red-800 p-3 text-sm font-semibold flex items-center gap-2">
                      <XCircle size={16} aria-hidden /> {t("hold_rejected")}
                    </p>
                  ) : (
                  <ol className="mt-3 grid grid-cols-3 gap-2">
                    {(["sent", "received", "on_hold"] as const).map((s, i) => {
                      const order = ["sent", "received", "on_hold"].indexOf(c.bank_hold!.status);
                      const done = i <= order;
                      return (
                        <li key={s} className={`rounded-xl p-3 text-center text-sm ${done ? (s === "on_hold" ? "bg-indiagreen-500 text-white font-semibold" : "bg-green-50 text-green-800") : "bg-slate-50 text-slate-500"}`}>
                          {done ? <CheckCircle2 size={16} className="mx-auto mb-1" /> : <Loader2 size={16} className={`mx-auto mb-1 ${i === order + 1 ? "animate-spin" : ""}`} />}
                          {s === "sent" ? t("hold_sent") : s === "received" ? t("hold_received") : t("hold_on")}
                        </li>
                      );
                    })}
                  </ol>
                  )}
                </div>
              )}
              <div className="mt-4 flex flex-col sm:flex-row gap-2">
                <a href="tel:1930" className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 text-white px-4 py-3 font-semibold hover:bg-red-700">
                  <Phone size={18} /> {t("call_1930_short")}
                </a>
                <button
                  onClick={async () => {
                    try {
                      setC(await requestCallback(c.ack_no));
                    } catch {
                      /* the tel:1930 button next to it still works */
                    }
                  }}
                  disabled={c.callback_requested}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-red-300 text-red-700 px-4 py-3 font-semibold hover:bg-red-50 disabled:opacity-60"
                >
                  <PhoneCall size={18} /> {c.callback_requested ? t("callback_booked") : t("callback_request")}
                </button>
              </div>
            </section>
          )}

          {/* Resolution feedback (D6) */}
          {c.status === "closed" && (
            <section className="card p-5 border-navy-100" aria-labelledby="fb-h">
              <h2 id="fb-h" className="font-semibold text-navy-900">{t("fb_title")}</h2>
              {fb ? (
                <div className="mt-3 space-y-1" role="status">
                  <p className="flex gap-0.5" aria-label={t("fb_stars", { n: fb.rating })}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} size={22} className={n <= fb.rating ? "fill-saffron-500 text-saffron-500" : "text-slate-300"} aria-hidden />
                    ))}
                  </p>
                  <p className="text-sm text-slate-700">{t("fb_thanks")}</p>
                  {fb.review && <p className="text-sm text-navy-800">{t("fb_review")}</p>}
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  <div className="flex gap-1" role="radiogroup" aria-labelledby="fb-h">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        role="radio"
                        aria-checked={stars === n}
                        aria-label={t("fb_stars", { n })}
                        onClick={() => setStars(n)}
                        className="p-1 rounded-lg hover:bg-slate-50"
                      >
                        <Star size={30} className={n <= stars ? "fill-saffron-500 text-saffron-500" : "text-slate-300"} aria-hidden />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={fbComment}
                    onChange={(e) => setFbComment(e.target.value)}
                    placeholder={t("fb_comment")}
                    aria-label={t("fb_comment")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                  {fbErr && <p className="text-sm text-red-700">{fbErr}</p>}
                  <button
                    disabled={!stars || busy}
                    onClick={async () => {
                      setBusy(true);
                      setFbErr("");
                      try {
                        setFb(await submitFeedback(c.ack_no, stars, fbComment));
                      } catch (e) {
                        setFbErr(e instanceof Error ? e.message : String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-xl bg-navy-700 hover:bg-navy-800 text-white px-4 py-2 font-semibold disabled:opacity-40"
                  >
                    {t("fb_send")}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Timeline + escalation history (D1, D3) */}
          <section className="card p-5" aria-labelledby="tl-h">
            <h2 id="tl-h" className="font-semibold text-navy-900">{t("timeline")}</h2>
            {locale !== "en-IN" && <p className="mt-1 text-xs text-slate-600">{t("server_note")}</p>}
            {escalations.length > 0 && (
              <p className="mt-1 text-sm text-red-700">
                {t("escalated_times", { n: escalations.length })}
              </p>
            )}
            <ol className="mt-4 relative border-l-2 border-slate-200 ml-2 space-y-4">
              {[...c.events].reverse().map((e) => (
                <li key={e.id} className="ml-5">
                  <span className="absolute -left-[11px] grid place-items-center h-5 w-5 rounded-full bg-white">{eventIcon(e)}</span>
                  <p className={`text-sm ${e.action_code === "escalated" || e.action_code === "citizen_escalation" ? "font-semibold text-red-800" : "text-slate-800"}`}>
                    {e.note.replace(/ \[L\d-\d+\]$/, "")}
                  </p>
                  <p className="text-xs text-slate-600">
                    {e.actor} · {new Date(e.at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "medium" })}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="lg:col-span-2 space-y-6">
          {/* Notifications inbox (D4, simulated) */}
          <section className="card p-5" aria-labelledby="sms-h">
            <h2 id="sms-h" className="font-semibold text-navy-900 flex items-center gap-2">
              <Bell size={18} /> {t("sms_updates")}
            </h2>
            <ul className="mt-3 space-y-2 max-h-72 overflow-auto" tabIndex={0} aria-labelledby="sms-h">
              {notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="flex items-center gap-1 text-xs text-slate-600 mb-1">
                    <MessageSquare size={12} /> {n.channel.toUpperCase()} · {new Date(n.at).toLocaleTimeString(locale)}
                  </p>
                  {n.text}
                </li>
              ))}
              {notes.length === 0 && <li className="text-sm text-slate-600">{t("no_messages")}</li>}
            </ul>
          </section>

          {/* Safety checklist (B5) */}
          {c.amount_lost > 0 && (
            <section className="card p-5" aria-labelledby="safe-h">
              <h2 id="safe-h" className="font-semibold text-navy-900 flex items-center gap-2">
                <ShieldCheck size={18} /> {t("do_now")}
              </h2>
              <ul className="mt-3 space-y-2">
                {SAFETY.map((s, i) => (
                  <li key={s}>
                    <label className="flex items-start gap-2 text-sm cursor-pointer">
                      <input type="checkbox" className="mt-0.5" checked={checked[i]} onChange={() => setChecked((p) => p.map((v, j) => (j === i ? !v : v)))} />
                      <span className={checked[i] ? "line-through text-slate-500" : ""}>
                        {tx(s)}
                        {s.includes("Sanchar Saathi") && (
                          <>
                            {" "}
                            <a href="https://sancharsaathi.gov.in" target="_blank" rel="noreferrer" className="text-navy-700 underline">
                              ↗ sancharsaathi.gov.in
                            </a>
                          </>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Case details + evidence manifest */}
          <section className="card p-5" aria-labelledby="det-h">
            <h2 id="det-h" className="font-semibold text-navy-900">{t("your_complaint")}</h2>
            <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap">{c.story}</p>
            {c.suspect.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {c.suspect.map((s, i) => (
                  <li key={i} className="text-xs rounded-full bg-red-50 text-red-800 px-2 py-0.5">
                    {t(entityKey(s.type))}: <span className="font-mono">{s.value}</span>
                  </li>
                ))}
              </ul>
            )}
            {c.evidence.length > 0 && (
              <div className="mt-4">
                <p className="text-xs uppercase tracking-wide text-slate-600">{t("evidence_manifest")}</p>
                <ul className="mt-2 space-y-1.5">
                  {c.evidence.map((f) => (
                    <li key={f.id} className="text-xs">
                      <p className="font-medium truncate">{f.name}</p>
                      <p className="flex items-center gap-1 text-slate-600 font-mono break-all">
                        <Fingerprint size={12} className="shrink-0" /> {f.sha256}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Prevention tips matched to crime type */}
          <section className="card p-5 bg-saffron-50 border-saffron-100" aria-labelledby="tip-h">
            <h2 id="tip-h" className="font-semibold text-navy-900 flex items-center gap-2">
              <Lightbulb size={18} className="text-saffron-600" /> {t("stay_safe")}
            </h2>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
              {tips.map((tip) => (
                <li key={tip}>• {tx(tip)}</li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
