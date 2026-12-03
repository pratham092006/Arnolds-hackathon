"use client";

import { useEffect, useRef, useState } from "react";
import { transcribeMarathi } from "@/citizen/lib/api";
import { type BrowserRecording, startMarathiRecording } from "@/citizen/lib/marathi-voice";

type Status = "idle" | "starting" | "recording" | "processing";
type Bridge = { postMessage: (command: string) => void };
type VoiceEvent = CustomEvent<{ id: string; status: string; text?: string }>;

function nativeBridge() {
  return (window as Window & { CyberSurakshaVoice?: Bridge }).CyberSurakshaVoice;
}

export function useMarathiVoice(onText: (text: string) => void) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const id = useRef<string | null>(null);
  const recording = useRef<BrowserRecording | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchController = useRef<AbortController | null>(null);
  const onTextRef = useRef(onText);

  useEffect(() => { onTextRef.current = onText; }, [onText]);

  useEffect(() => {
    const listener = (event: Event) => {
      const update = (event as VoiceEvent).detail;
      if (!update || update.id !== id.current) return;
      switch (update.status) {
        case "recording":
        case "processing":
          setStatus(update.status);
          return;
        case "cancelled":
          break;
        case "result":
          if (update.text) onTextRef.current(update.text);
          break;
        case "denied":
          setError("मायक्रोफोन वापरण्याची परवानगी द्या.");
          break;
        case "error":
          setError(update.text || "मराठी आवाज ओळखता आला नाही. पुन्हा प्रयत्न करा.");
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
    const controller = new AbortController();
    fetchController.current = controller;
    try {
      const text = await transcribeMarathi(await current.stop(), controller.signal);
      if (id.current === active) onTextRef.current(text);
    } catch (failure) {
      if (id.current === active) {
        setError(failure instanceof Error ? failure.message : "मराठी आवाज ओळखता आला नाही.");
      }
    } finally {
      if (id.current === active) {
        id.current = null;
        setStatus("idle");
      }
    }
  }

  async function start() {
    if (id.current) return;
    const active = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    id.current = active;
    setError("");
    setStatus("starting");
    const bridge = nativeBridge();
    if (bridge) {
      bridge.postMessage(`start:${active}`);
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
        ? "मायक्रोफोन वापरण्याची परवानगी द्या."
        : failure instanceof Error ? failure.message : "मायक्रोफोन सुरू करता आला नाही.");
    }
  }

  return { status, error, start, stop };
}
