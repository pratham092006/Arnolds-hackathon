"use client";

import { useEffect, useRef, useState } from "react";
import { transcribeSpeech } from "@/citizen/lib/api";
import { type BrowserRecording, startMarathiRecording } from "@/citizen/lib/marathi-voice";
import { useApp } from "./Providers";

type Status = "idle" | "starting" | "recording" | "processing";
type Bridge = { postMessage: (command: string) => void };
type VoiceEvent = CustomEvent<{ id: string; status: string; text?: string }>;

/** The phone app's native recorder, injected into its in-app browser. */
export function nativeBridge() {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { CyberSurakshaVoice?: Bridge }).CyberSurakshaVoice;
}

/**
 * Records speech and has the API transcribe it (Whisper). Used for Marathi everywhere, and
 * for every language where the browser has no speech recognition, such as the iPhone app.
 * `language` is a 2-letter app language code ("hi", "mr", ...).
 */
export function useServerVoice(onText: (text: string) => void, language: string) {
  const { t } = useApp();
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; }, [t]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const id = useRef<string | null>(null);
  const recording = useRef<BrowserRecording | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchController = useRef<AbortController | null>(null);
  const onTextRef = useRef(onText);
  const languageRef = useRef(language);

  useEffect(() => { onTextRef.current = onText; }, [onText]);
  useEffect(() => { languageRef.current = language; }, [language]);

  /** Upload a recording from this page (same origin as the portal) and insert the text. */
  async function transcribeHere(active: string, audio: Blob) {
    setStatus("processing");
    const controller = new AbortController();
    fetchController.current = controller;
    try {
      const text = await transcribeSpeech(audio, languageRef.current, controller.signal);
      if (id.current === active) onTextRef.current(text);
    } catch (failure) {
      if (id.current === active) {
        setError(failure instanceof Error ? failure.message : tRef.current("voice_failed"));
      }
    } finally {
      if (id.current === active) {
        id.current = null;
        setStatus("idle");
      }
    }
  }
  const transcribeRef = useRef(transcribeHere);
  transcribeRef.current = transcribeHere;

  useEffect(() => {
    const listener = (event: Event) => {
      const update = (event as VoiceEvent).detail;
      if (!update || update.id !== id.current) return;
      switch (update.status) {
        case "recording":
        case "processing":
          setStatus(update.status);
          return;
        case "audio": {
          // The phone app recorded a WAV (base64). Upload it from the page: the page's requests
          // go through the portal's own origin, which the app's native networking may not reach.
          const bytes = Uint8Array.from(atob(update.text ?? ""), (c) => c.charCodeAt(0));
          void transcribeRef.current(update.id, new Blob([bytes], { type: "audio/wav" }));
          return;
        }
        case "cancelled":
          break;
        case "result":
          if (update.text) onTextRef.current(update.text);
          break;
        case "denied":
          setError(tRef.current("mic_denied"));
          break;
        case "error":
          setError(update.text || tRef.current("voice_failed"));
          break;
        default:
          return;
      }
      id.current = null;
      setStatus("idle");
    };
    function cancel() {
      if (timer.current) clearTimeout(timer.current);
      if (id.current) nativeBridge()?.postMessage(`cancel:${id.current}`);
      id.current = null;
      fetchController.current?.abort();
      if (recording.current) void recording.current.cancel().catch(() => {});
      recording.current = null;
    }
    window.addEventListener("cyber-suraksha-voice", listener);
    window.addEventListener("pagehide", cancel);
    return () => {
      window.removeEventListener("cyber-suraksha-voice", listener);
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }, []);

  async function stop() {
    const active = id.current;
    if (!active || status === "processing") return;
    const bridge = nativeBridge();
    if (bridge) {
      bridge.postMessage(`stop:${active}`);
      return;
    }
    const current = recording.current;
    if (!current) return;
    recording.current = null;
    if (timer.current) clearTimeout(timer.current);
    setStatus("processing");
    let audio: Blob;
    try {
      audio = await current.stop();
    } catch (failure) {
      if (id.current === active) {
        setError(failure instanceof Error ? failure.message : t("voice_failed"));
        id.current = null;
        setStatus("idle");
      }
      return;
    }
    await transcribeHere(active, audio);
  }

  async function start() {
    if (id.current) return;
    const active = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    id.current = active;
    setError("");
    setStatus("starting");
    const bridge = nativeBridge();
    if (bridge) {
      bridge.postMessage(`start:${active}:${language}`);
      return;
    }
    try {
      const current = await startMarathiRecording();
      if (id.current !== active) {
        await current.cancel();
        return;
      }
      recording.current = current;
      setStatus("recording");
      timer.current = setTimeout(() => void stop(), 29_000);
    } catch (failure) {
      if (id.current !== active) return;
      id.current = null;
      setStatus("idle");
      setError(failure instanceof Error && failure.name === "NotAllowedError"
        ? t("mic_denied")
        : failure instanceof Error ? failure.message : t("voice_error", { e: "microphone unavailable" }));
    }
  }

  return { status, error, start, stop };
}
