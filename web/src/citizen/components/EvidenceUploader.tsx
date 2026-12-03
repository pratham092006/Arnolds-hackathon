"use client";

import { useRef, useState } from "react";
import { CheckCircle2, FileImage, Fingerprint, Loader2, Upload, X } from "lucide-react";
import type { EvidenceFile } from "@/citizen/lib/types";
import { processEvidence } from "@/citizen/lib/api";
import { entityKey } from "./EntityEditor";
import { useApp } from "./Providers";

/** A3 + A4: upload, SHA-256 hash, OCR + AI extraction, evidence manifest. */
export function EvidenceUploader({ files, onChange }: { files: EvidenceFile[]; onChange: (f: EvidenceFile[]) => void }) {
  const { t } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<{ name: string; progress: number } | null>(null);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);

  async function handle(list: FileList | null) {
    if (!list?.length) return;
    setError("");
    let acc = files;
    for (const file of Array.from(list)) {
      if (file.size > 10 * 1024 * 1024) {
        setError(t("file_too_big", { name: file.name }));
        continue;
      }
      setBusy({ name: file.name, progress: 0 });
      try {
        const ev = await processEvidence(file, (p) => setBusy({ name: file.name, progress: p }));
        acc = [...acc, ev];
        onChange(acc);
      } catch (e) {
        setError(e instanceof Error ? e.message : t("upload_failed"));
      }
    }
    setBusy(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          handle(e.dataTransfer.files);
        }}
        className={`rounded-xl border-2 border-dashed p-5 text-center ${drag ? "border-navy-500 bg-navy-50" : "border-slate-300 bg-slate-50"}`}
      >
        <Upload className="mx-auto text-navy-600" aria-hidden />
        <p className="mt-2 text-sm text-slate-600">{t("upload_hint")}</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-3 rounded-lg bg-navy-700 hover:bg-navy-800 text-white px-4 py-2 text-sm font-semibold"
        >
          {t("choose_files")}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.txt"
          className="sr-only"
          aria-label={t("choose_files")}
          onChange={(e) => handle(e.target.files)}
        />
      </div>

      {busy && (
        <div className="flex items-center gap-2 text-sm text-navy-800" aria-live="polite">
          <Loader2 size={16} className="animate-spin" aria-hidden />
          {t("reading_file", { name: busy.name })} {busy.progress > 0 && `${Math.round(busy.progress * 100)}%`}
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}

      {files.map((f) => (
        <div key={f.id} className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-start gap-3">
            <FileImage className="text-slate-600 shrink-0" size={20} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-sm truncate">{f.name}</p>
              <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5">
                <Fingerprint size={12} aria-hidden />
                <span className="font-mono truncate" title={f.sha256}>
                  SHA-256 {f.sha256.slice(0, 16)}…
                </span>
                · {(f.size / 1024).toFixed(0)} KB
              </p>
            </div>
            <button
              type="button"
              aria-label={`${t("remove")} ${f.name}`}
              onClick={() => onChange(files.filter((x) => x.id !== f.id))}
              className="p-1 rounded text-slate-500 hover:text-red-600"
            >
              <X size={16} />
            </button>
          </div>
          {f.extracted && f.extracted.entities.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="text-xs text-indiagreen-600 flex items-center gap-1 mr-1">
                <CheckCircle2 size={12} aria-hidden /> {t("found")}
              </span>
              {f.extracted.entities.map((e, i) => (
                <span key={i} className="text-xs rounded-full bg-navy-50 text-navy-800 px-2 py-0.5">
                  {t(entityKey(e.type))}: <span className="font-mono">{e.type === "amount" ? `₹${Number(e.value).toLocaleString("en-IN")}` : e.value}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-600">{t("nothing_read")}</p>
          )}
        </div>
      ))}
    </div>
  );
}
