"use client";
import { useState } from "react";
import Link from "next/link";
import { Loader2, MessageCircle, Send, Sparkles } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { VoiceButton } from "@/citizen/components/VoiceButton";
import { LANGS } from "@/citizen/lib/i18n";
import { askAssistant } from "@/citizen/lib/api";
import type { AiCheck, ChatTurn } from "@/citizen/lib/types";
import type { TKey } from "@/citizen/lib/i18n";

const RISK_PILL: Record<AiCheck["risk"], string> = {
  low: "bg-green-100 text-green-800",
  medium: "bg-saffron-100 text-saffron-600",
  high: "bg-red-100 text-red-800",
};

// What to do next is fixed, reviewed text, never model output: phone numbers and safety steps
// must not be invented.
const SITUATIONS = ["nothing", "clicked", "shared", "paid"] as const;
type Situation = (typeof SITUATIONS)[number];

/** "gemma3:12b" -> "Gemma 3 (12B)"; "claude" -> "Claude". */
export function modelName(model: string): string {
  if (model === "claude") return "Claude";
  const [name, size] = model.split(":");
  const pretty = name.replace(/^([a-z]+)(\d.*)?$/, (_, n: string, v?: string) =>
    n.charAt(0).toUpperCase() + n.slice(1) + (v ? ` ${v}` : ""));
  return size ? `${pretty} (${size.toUpperCase()})` : pretty;
}

function ModelNote({ model }: { model: string }) {
  const { t } = useApp();
  return (
    <p className="text-xs text-slate-500">
      {model === "cache"
        ? t("ai_cache")
        : t(model === "claude" ? "ai_cloud" : "ai_local", { model: modelName(model) })}
    </p>
  );
}

/** C1: the AI's read of a checked message, next steps, and a follow-up chat. */
export function AiAssistant({ ai, message }: { ai: AiCheck; message: string }) {
  const { t, prefs } = useApp();
  const speechLang = LANGS.find((l) => l.code === prefs.lang)?.speech ?? "en-IN";
  const [situation, setSituation] = useState<Situation>("nothing");
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [chatModel, setChatModel] = useState<string | null>(null);

  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(false);
    try {
      const r = await askAssistant(message, chat, q);
      setChat((c) => [...c, { role: "user", content: q }, { role: "assistant", content: r.answer }]);
      setChatModel(r.model);
      setQuestion("");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-navy-900 flex items-center gap-2">
            <Sparkles size={18} className="text-navy-700" /> {t("ai_title")}
          </h2>
          {ai.scam_type && <p className="mt-0.5 text-lg font-semibold text-slate-900">{ai.scam_type}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${RISK_PILL[ai.risk]}`}>
          {t(`ai_risk_${ai.risk}` as TKey)}
        </span>
      </div>

      <p className="text-slate-800 leading-relaxed">{ai.explanation}</p>

      {ai.red_flags.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-navy-900">{t("ai_why")}</h3>
          <ul className="mt-2 space-y-2">
            {ai.red_flags.map((f) => (
              <li key={f.quote} className="rounded-xl bg-saffron-100/60 px-3 py-2 text-sm">
                <mark className="bg-transparent font-semibold text-red-800">“{f.quote}”</mark>
                <span className="block text-slate-700">{f.why}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ai.risk !== "low" && (
        <div>
          <h3 className="text-sm font-semibold text-navy-900">{t("ai_situation")}</h3>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("ai_situation")}>
            {SITUATIONS.map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={situation === s}
                onClick={() => setSituation(s)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  situation === s ? "border-navy-700 bg-navy-900 text-white" : "border-slate-300 bg-white hover:border-navy-500"
                }`}
              >
                {t(`sit_${s}` as TKey)}
              </button>
            ))}
          </div>
          <ol className="mt-3 space-y-1.5 text-sm text-slate-800 list-decimal pl-5">
            {[1, 2, 3].map((n) => (
              <li key={n}>{t(`step_${situation}_${n}` as TKey)}</li>
            ))}
          </ol>
          {situation === "paid" && (
            <Link href="/report?lost=1" className="mt-3 inline-flex rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-semibold">
              {t("card_lost_title")}
            </Link>
          )}
        </div>
      )}

      <ModelNote model={ai.model} />

      <div className="border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-navy-900 flex items-center gap-2">
          <MessageCircle size={16} /> {t("ask_title")}
        </h3>
        <p className="text-xs text-slate-500">{t("ask_hint")}</p>

        {chat.length > 0 && (
          <ul className="mt-3 space-y-2" aria-live="polite">
            {chat.map((turn, i) => (
              <li
                key={i}
                className={`rounded-xl px-3 py-2 text-sm whitespace-pre-line ${
                  turn.role === "user" ? "ml-8 bg-navy-900 text-white" : "mr-8 bg-slate-100 text-slate-800"
                }`}
              >
                <span className="sr-only">{turn.role === "user" ? t("ask_you") : t("ai_title")}: </span>
                {turn.content}
              </li>
            ))}
          </ul>
        )}
        {busy && (
          <p className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <Loader2 size={14} className="animate-spin" /> {t("ask_thinking")}
          </p>
        )}
        {error && <p className="mt-2 text-xs text-red-700">{t("ask_error")}</p>}

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
        >
          <label htmlFor="ask-input" className="sr-only">{t("ask_title")}</label>
          <input
            id="ask-input"
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t("ask_placeholder")}
            className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Send size={16} /> {t("ask_btn")}
          </button>
        </form>
        <div className="mt-2">
          <VoiceButton
            defaultLang={speechLang}
            listeningLabel={t("listening")}
            onText={(txt) => setQuestion((q) => (q ? `${q} ${txt}` : txt).slice(0, 500))}
          />
        </div>
        {chatModel && chatModel !== ai.model && <div className="mt-2"><ModelNote model={chatModel} /></div>}
      </div>
    </div>
  );
}
