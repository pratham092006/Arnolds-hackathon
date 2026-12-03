"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { SPEECH_LANGS } from "@/citizen/lib/i18n";
import { useApp } from "./Providers";

// Minimal typing for the Web Speech API (not in TS's DOM lib).
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

function getRecognition(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => SpeechRecognitionLike) | null;
}

/**
 * Voice input (A5). Uses the browser's speech recognition for now; the back
 * end swaps in Bhashini / Whisper for languages the browser lacks.
 */
export function VoiceButton({
  defaultLang,
  onText,
  listeningLabel,
}: {
  defaultLang: string;
  onText: (text: string) => void;
  listeningLabel: string;
}) {
  const { t } = useApp();
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState(defaultLang);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => setSupported(!!getRecognition()), []);
  useEffect(() => setLang(defaultLang), [defaultLang]);

  function start() {
    const R = getRecognition();
    if (!R) return;
    setError("");
    const rec = new R();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let finalText = "";
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interimText += r[0].transcript;
      }
      if (finalText) onText(finalText.trim());
      setInterim(interimText);
    };
    rec.onerror = (e) => {
      setError(e.error === "not-allowed" ? t("mic_denied") : t("voice_error", { e: e.error }));
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
      setInterim("");
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  function stop() {
    recRef.current?.stop();
  }

  if (!supported) return null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <select
          aria-label={t("voice_lang")}
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          disabled={listening}
          className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
        >
          {SPEECH_LANGS.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={listening ? stop : start}
          aria-pressed={listening}
          aria-label={listening ? t("voice_stop") : t("voice_start")}
          className={`grid place-items-center h-10 w-10 rounded-full text-white ${listening ? "bg-red-600 pulse-ring" : "bg-navy-700 hover:bg-navy-800"}`}
        >
          {listening ? <Square size={16} /> : <Mic size={18} />}
        </button>
      </div>
      {listening && (
        <p className="text-xs text-red-700" aria-live="polite">
          {listeningLabel} {interim && <span className="italic text-slate-500">“{interim}”</span>}
        </p>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
