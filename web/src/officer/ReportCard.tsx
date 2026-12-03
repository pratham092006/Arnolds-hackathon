"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Download, FileWarning, MessageSquareWarning } from "lucide-react";
import { fmtMinutes, ROLE_LABEL, rupees, utc, type EscalationReport } from "./api";

const when = (s: string | null) => utc(s)?.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium" }) ?? "—";

function Row({ label, children, bad }: { label: string; children: React.ReactNode; bad?: boolean }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1 border-b border-slate-100 last:border-0">
      <dt className="text-slate-600">{label}</dt>
      <dd className={bad ? "font-semibold text-red-800" : "text-slate-900"}>{children}</dd>
    </div>
  );
}

/** One missed-deadline report: who had the case, what they did, how late, who has it now. */
export function ReportCard({ r, showCase }: { r: EscalationReport; showCase?: boolean }) {
  const [open, setOpen] = useState(false);
  const breach = r.kind === "sla_breach";
  const did = r.actions_taken
    ? `${r.actions_taken} action(s) recorded`
    : r.times_opened
      ? `Opened the case ${r.times_opened} time(s), no action recorded`
      : "Never opened the case, no action recorded";

  function download() {
    const blob = new Blob([r.report_text], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `missed-deadline-${r.ack_no}-L${r.from_level}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <article className={`rounded-lg border p-4 ${breach ? "border-red-200 bg-red-50/40" : "border-amber-300 bg-amber-50/40"}`}>
      <header className="flex flex-wrap items-center gap-2">
        {breach ? <FileWarning size={18} className="text-red-700" aria-hidden /> : <MessageSquareWarning size={18} className="text-amber-700" aria-hidden />}
        <h3 className="font-semibold text-navy-900">
          {breach ? "Missed deadline" : "Citizen requested escalation"} · L{r.from_level} → L{r.to_level}
        </h3>
        {r.golden_hour && <span className="rounded bg-red-600 text-white text-xs font-bold px-1.5 py-0.5">GOLDEN HOUR</span>}
        {showCase && (
          <Link href={`/officer/cases/${r.complaint_id}`} className="ml-auto text-sm font-semibold text-navy-700 hover:underline">
            {r.ack_no} · {rupees(r.amount_lost)}
          </Link>
        )}
      </header>
      <dl className="mt-3 text-sm">
        <Row label="Officer responsible">
          {r.failed_officer_name ? (
            <>
              <span className="font-semibold">{r.failed_officer_name}</span>
              <span className="text-slate-600">
                {" "}· {r.failed_officer_role ? ROLE_LABEL[r.failed_officer_role] : ""}{r.failed_officer_station ? ` · ${r.failed_officer_station}` : ""}
              </span>
            </>
          ) : (
            <span className="font-semibold text-red-800">Nobody was assigned (routing gap)</span>
          )}
        </Row>
        <Row label="Had the case since">{when(r.assigned_at)}</Row>
        <Row label="Deadline">{when(r.sla_due_at)}</Row>
        <Row label="Escalated" bad={r.overdue_minutes != null}>
          {when(r.created_at)}
          {r.overdue_minutes != null && ` (${fmtMinutes(r.overdue_minutes)} late)`}
        </Row>
        <Row label="Acknowledged" bad={!r.acknowledged}>{r.acknowledged ? "Yes" : "No"}</Row>
        <Row label="What they did" bad={!r.actions_taken}>{did}</Row>
        <Row label="Warnings ignored" bad={r.warnings_ignored.length > 0}>
          {r.warnings_ignored.length ? r.warnings_ignored.map((w) => `${w}%`).join(", ") : "None sent"}
        </Row>
        {r.failed_officer_name && breach && (
          <Row label="Missed deadlines" bad={r.prior_misses > 0}>
            {r.prior_misses + 1} in total{r.prior_misses > 0 && " (repeat)"}
          </Row>
        )}
        <Row label="Sent to">{r.sent_to_name ?? <span className="text-red-800">No officer at this level</span>}</Row>
        <Row label="Reason">{r.reason}</Row>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold">
          {open ? "Hide full report" : "Show full report"}
        </button>
        <button onClick={download} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold inline-flex items-center gap-1.5">
          <Download size={14} aria-hidden /> Download .txt
        </button>
      </div>
      {open && <pre tabIndex={0} aria-label={`Full report for ${r.ack_no}`} className="mt-3 overflow-x-auto rounded-lg bg-white border border-slate-200 p-3 text-xs leading-relaxed">{r.report_text}</pre>}
      {breach && !r.failed_officer_name && (
        <p className="mt-2 text-xs text-slate-600 flex items-center gap-1"><AlertTriangle size={12} aria-hidden /> No owner at that level: check the station&apos;s officer list.</p>
      )}
    </article>
  );
}
