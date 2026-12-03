// Single entry point the UI uses for data. When NEXT_PUBLIC_API_URL is set,
// calls go to the FastAPI back end (contract in /web/API_CONTRACT.md);
// otherwise the in-browser mock answers, so the front end runs standalone.

import type { Classification, Complaint, EvidenceFile, NewComplaintInput, Notification, ScamCheckResult, Entity } from "./types";
import { classifyStory } from "./mock/classifier";
import { extractEvidence } from "./mock/extract";
import { reportSuspectLocal, runScamCheck } from "./mock/scamcheck";
import * as store from "./mock/store";

const BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
export const USING_MOCK = !BASE;

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: init?.body instanceof FormData ? init.headers : { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      msg = body.detail ?? body.message ?? msg;
    } catch {
      /* not JSON */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function classify(story: string, language: string): Promise<Classification> {
  if (BASE) return http("/ai/classify", { method: "POST", body: JSON.stringify({ story, language }) });
  await delay(600);
  return classifyStory(story);
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(h))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function ocrImage(file: File, onProgress?: (p: number) => void): Promise<string> {
  const { recognize } = await import("tesseract.js");
  const result = await recognize(file, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress);
    },
  });
  return result.data.text;
}

/**
 * Hashes the file (A4), then runs OCR + extraction (A3). With a back end, the
 * file is uploaded and the server's extraction is returned; the local hash is
 * sent too so the server can confirm integrity.
 */
export async function processEvidence(file: File, onProgress?: (p: number) => void): Promise<EvidenceFile> {
  const buf = await file.arrayBuffer();
  const sha256 = await sha256Hex(buf);
  const base: EvidenceFile = {
    id: Math.random().toString(36).slice(2, 10),
    name: file.name,
    size: file.size,
    mime: file.type || "application/octet-stream",
    sha256,
    uploaded_at: new Date().toISOString(),
    extracted: null,
  };

  if (BASE) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("sha256", sha256);
    return http<EvidenceFile>("/evidence", { method: "POST", body: fd });
  }

  let text = "";
  if (file.type.startsWith("image/")) {
    try {
      text = await ocrImage(file, onProgress);
    } catch {
      text = "";
    }
  } else if (file.type.startsWith("text/") || /\.(txt|csv)$/i.test(file.name)) {
    text = new TextDecoder().decode(buf);
  }
  return { ...base, extracted: text ? extractEvidence(text) : null };
}

export async function extractFromText(text: string) {
  if (BASE) return http<ReturnType<typeof extractEvidence>>("/ai/extract", { method: "POST", body: JSON.stringify({ text }) });
  return extractEvidence(text);
}

export async function createComplaint(input: NewComplaintInput): Promise<Complaint> {
  if (BASE) return http("/complaints", { method: "POST", body: JSON.stringify(input) });
  await delay(700);
  return store.createComplaintMock(input);
}

export async function getComplaint(ack: string): Promise<Complaint | null> {
  if (BASE) {
    try {
      return await http<Complaint>(`/complaints/${encodeURIComponent(ack)}`);
    } catch {
      return null;
    }
  }
  return store.getComplaintMock(ack);
}

export async function listMyComplaints(phone?: string): Promise<Complaint[]> {
  if (BASE) return http(`/complaints${phone ? `?phone=${encodeURIComponent(phone)}` : ""}`);
  return store.listComplaintsMock(phone);
}

export async function requestEscalation(ack: string, reason: string): Promise<Complaint> {
  if (BASE) return http(`/complaints/${encodeURIComponent(ack)}/escalate`, { method: "POST", body: JSON.stringify({ reason }) });
  return store.requestEscalationMock(ack, reason);
}

export async function requestCallback(ack: string): Promise<Complaint> {
  if (BASE) return http(`/complaints/${encodeURIComponent(ack)}/callback`, { method: "POST" });
  return store.requestCallbackMock(ack);
}

export async function getNotifications(ack?: string): Promise<Notification[]> {
  if (BASE) return http(`/notifications${ack ? `?ack_no=${encodeURIComponent(ack)}` : ""}`);
  return store.getNotifications(ack);
}

export async function scamCheck(input: string): Promise<ScamCheckResult> {
  if (BASE) return http("/scam-check", { method: "POST", body: JSON.stringify({ input }) });
  await delay(500);
  return runScamCheck(input);
}

export async function reportSuspect(entity: Entity, note: string): Promise<void> {
  if (BASE) {
    await http("/suspects/report", { method: "POST", body: JSON.stringify({ ...entity, note }) });
    return;
  }
  reportSuspectLocal(entity);
}

export { canCitizenEscalate, getDemo, setDemo, seedDemoCase, resetMock } from "./mock/store";
