"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { SPEECH_LANGS } from "@/citizen/lib/i18n";
import { useApp } from "./Providers";
import { nativeBridge, useServerVoice } from "./useServerVoice";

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
 * Browser speech recognition where it exists and works (Chrome, Safari). Marathi, and every
 * language inside the phone app or a browser without recognition, records audio instead and
 * has the API transcribe it.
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
  const [native, setNative] = useState(false);
  const [ready, setReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState(defaultLang);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  const server = useServerVoice(onText, lang.split("-")[0]);
  // The in-app browser (iOS WKWebView, Android WebView) has no usable speech recognition.
  const useServer = lang === "mr-IN" || native || !supported;
  const active = useServer ? server.status === "recording" : listening;
  const pending = server.status === "starting" || server.status === "processing";

  useEffect(() => {
    setSupported(!!getRecognition());
    setNative(!!nativeBridge());
    setReady(true);
  }, []);
  useEffect(() => () => {
    const rec = recRef.current;
    if (rec) {
      rec.onresult = rec.onerror = rec.onend = null;
      rec.stop();
    }
  }, []);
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
        if (r.isFinal) finalText += ` ${r[0].transcript.trim()}`;
        else interimText += ` ${r[0].transcript.trim()}`;
      }
      if (finalText.trim()) onText(finalText.trim());
      setInterim(interimText.trim());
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
    try {
      rec.start();
      setListening(true);
    } catch {
      setError(t("voice_error", { e: "microphone unavailable" }));
    }
  }

  function stop() {
    recRef.current?.stop();
  }

  if (!ready) return null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <select
          aria-label={t("voice_lang")}
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          disabled={listening || server.status !== "idle"}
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
          onClick={useServer ? (active ? server.stop : server.start) : (active ? stop : start)}
          disabled={pending}
          aria-pressed={active}
          aria-label={active ? t("voice_stop") : t("voice_start")}
          className={`grid place-items-center h-10 w-10 rounded-full text-white disabled:opacity-50 ${active ? "bg-red-600 pulse-ring" : "bg-navy-700 hover:bg-navy-800"}`}
        >
          {pending ? <Loader2 size={17} className="animate-spin" /> : active ? <Square size={16} /> : <Mic size={18} />}
        </button>
      </div>
      {listening && (
        <p className="text-xs text-red-700" aria-live="polite">
          {listeningLabel} {interim && <span className="italic text-slate-600">“{interim}”</span>}
        </p>
      )}
      {useServer && (
        <p className="text-xs text-slate-600" aria-live="polite">
          {server.status === "recording" ? t("voice_recording") :
            server.status === "processing" ? t("voice_processing") :
            server.status === "starting" ? t("voice_starting") :
            t("voice_server_hint")}
        </p>
      )}
      {(useServer ? server.error : error) && <p role="alert" className="text-xs text-red-700">{useServer ? server.error : error}</p>}
    </div>
  );
}
