"use client";

import { useEffect, useState } from "react";
import { fmtLeft, type Sla } from "./api";

/** Ticks seconds_left down locally between polls. */
export function Countdown({ sla, fetchedAt, className = "" }: { sla: Sla; fetchedAt: number; className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (sla.paused) return <span className={`text-navy-700 font-semibold ${className}`}>Paused (waiting on citizen)</span>;
  if (sla.seconds_left == null) return <span className={`text-slate-600 ${className}`}>No deadline</span>;
  const left = sla.seconds_left - (now - fetchedAt) / 1000;
  const tone = left <= 0 ? "text-red-700" : left < 600 ? "text-saffron-600" : "text-navy-900";
  return <span className={`tabular-nums font-semibold ${tone} ${className}`}>{fmtLeft(left)}</span>;
}
