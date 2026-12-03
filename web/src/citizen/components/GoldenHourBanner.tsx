"use client";

import { useEffect, useState } from "react";
import { Phone, Siren } from "lucide-react";
import { formatDuration, GOLDEN_HOUR_WINDOW_MS } from "@/citizen/lib/sla";

/** B1: red banner with a live count-up since the transaction. */
export function GoldenHourBanner({ txnTime, compact = false }: { txnTime: string; compact?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const since = now - new Date(txnTime).getTime();
  const left = GOLDEN_HOUR_WINDOW_MS - since;
  const firstHour = since < 60 * 60 * 1000;

  return (
    <div role="alert" className="rounded-2xl bg-red-600 text-white p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <span className="grid place-items-center h-10 w-10 rounded-full bg-white/15 pulse-ring shrink-0">
          <Siren size={20} aria-hidden />
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-lg leading-tight">Golden Hour: act now</p>
          <p className="text-sm text-red-50">
            Money left your account <b className="tabular-nums">{formatDuration(since)}</b> ago.{" "}
            {firstHour ? "You are inside the first hour, when the chance of freezing it is highest." : `${formatDuration(left)} left in the 24-hour priority window.`}
          </p>
          {!compact && (
            <p className="text-sm text-red-50 mt-1">Your case goes to the priority queue and a bank hold request is sent the moment you submit.</p>
          )}
        </div>
        <a
          href="tel:1930"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-white text-red-700 px-3 py-2 font-bold text-sm shrink-0"
        >
          <Phone size={16} aria-hidden /> Call 1930
        </a>
      </div>
      <a href="tel:1930" className="sm:hidden mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-white text-red-700 px-3 py-2 font-bold text-sm">
        <Phone size={16} aria-hidden /> Call 1930
      </a>
    </div>
  );
}
