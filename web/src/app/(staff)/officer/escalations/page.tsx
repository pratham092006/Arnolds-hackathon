"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BellRing } from "lucide-react";
import { api, BASE, SUPERVISOR_ROLES, utc, type EscalationItem } from "@/officer/lib/api";
import { ErrorNote, GoldenTag, LevelTag, SlaClock, usePoll, useStaff } from "@/officer/components/Staff";

/** E3: escalated or breaching cases in the supervisor's area. Refreshes every 2 s for the demo. */
export default function EscalationsPage() {
  const { persona } = useStaff();
  const allowed = SUPERVISOR_ROLES.includes(persona.role);
  const { data, error } = usePoll<EscalationItem[]>(
    () => (allowed ? api.escalations(persona.id) : Promise.resolve([])), 2000, [persona.id, allowed],
  );

  // Highlight cases that appeared (or moved up a level) since the last refresh.
  const seen = useRef<Map<number, number> | null>(null);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!data) return;
    const prev = seen.current;
    const next = new Map(data.map((c) => [c.id, c.level]));
    if (prev) setFresh(new Set(data.filter((c) => prev.get(c.id) !== c.level).map((c) => c.id)));
    seen.current = next;
  }, [data]);
  useEffect(() => {
    seen.current = null;
  }, [persona.id]);

  if (!allowed) return <p className="text-sm">The escalation queue is for supervisors (SHO, SP, state nodal officer, I4C). Switch persona at the top right.</p>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Escalation queue</h1>
        <p className="text-sm text-slate-600">Cases in your area that missed a deadline or were escalated, with who let them lapse.</p>
      </div>
      <ErrorNote error={error} />
      {BASE && !data && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {data?.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-slate-500">Nothing escalated in your area.</p>}

      {!!data?.length && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-sm">
            <caption className="sr-only">Escalated cases</caption>
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Case</th>
                <th className="px-4 py-2.5">Now with</th>
                <th className="px-4 py-2.5">Missed by</th>
                <th className="px-4 py-2.5">Escalated</th>
                <th className="px-4 py-2.5">Deadline</th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className={`border-t border-slate-100 ${fresh.has(c.id) ? "flash" : ""}`}>
                  <td className="px-4 py-3">
                    <Link href={`/officer/case/${c.id}`} className="flex items-center gap-2 font-mono font-medium text-navy-700 hover:underline">
                      <LevelTag level={c.level} /> {c.ack_no}
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      {c.golden_hour && <GoldenTag />} {c.subcategory_label} · open {c.open_for_hours < 1 ? `${Math.round(c.open_for_hours * 60)} min` : `${c.open_for_hours.toFixed(1)} h`}
                    </div>
                  </td>
                  <td className="px-4 py-3">{c.level_label}<div className="text-xs text-slate-500">{c.owner_name ?? "unassigned"}</div></td>
                  <td className="px-4 py-3">
                    {c.breached_by.length ? (
                      <span className="inline-flex items-center gap-1 text-red-700"><BellRing size={14} aria-hidden /> {[...new Set(c.breached_by)].join(", ")}</span>
                    ) : <span className="text-slate-500">Citizen request</span>}
                  </td>
                  <td className="px-4 py-3 text-xs">{c.escalated_at ? utc(c.escalated_at).toLocaleTimeString("en-IN") : "Breaching now"}</td>
                  <td className="px-4 py-3"><SlaClock sla={c.sla} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
