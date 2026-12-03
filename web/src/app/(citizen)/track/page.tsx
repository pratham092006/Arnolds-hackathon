"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Search, Siren } from "lucide-react";
import { useApp } from "@/citizen/components/Providers";
import { getComplaint, listMyComplaints, seedDemoCase, USING_MOCK } from "@/citizen/lib/api";
import { LADDER } from "@/citizen/lib/sla";
import type { Complaint } from "@/citizen/lib/types";

export default function TrackPage() {
  const { t } = useApp();
  const router = useRouter();
  const [ack, setAck] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Complaint[]>([]);

  useEffect(() => {
    listMyComplaints().then(setMine).catch(() => setMine([]));
  }, []);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const a = ack.trim();
    if (!a) return;
    setBusy(true);
    const c = await getComplaint(a);
    setBusy(false);
    if (!c) {
      setError("No complaint found with that number. Check the SMS you received after filing.");
      return;
    }
    router.push(`/track/${c.ack_no}`);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <h1 className="text-2xl sm:text-3xl font-bold text-navy-900">{t("track_title")}</h1>
      <p className="mt-2 text-slate-600">
        See exactly who has your case, what they have done, and how long they have left to respond. Anonymous reports get a tracking number too.
      </p>

      <form onSubmit={go} className="mt-6 card p-4 sm:p-5 flex flex-col sm:flex-row gap-3">
        <label className="flex-1">
          <span className="sr-only">{t("track_enter")}</span>
          <input
            value={ack}
            onChange={(e) => setAck(e.target.value.replace(/\s/g, ""))}
            placeholder={t("track_enter")}
            inputMode="numeric"
            className="w-full rounded-xl border border-slate-300 px-3 py-3 font-mono"
          />
        </label>
        <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-navy-700 hover:bg-navy-800 text-white px-5 py-3 font-semibold">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Search size={18} />} {t("track_btn")}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-navy-900">Complaints on this device</h2>
          {USING_MOCK && (
            <button
              onClick={() => {
                const c = seedDemoCase();
                router.push(`/track/${c.ack_no}`);
              }}
              className="text-sm text-navy-700 hover:underline"
            >
              + Load demo case (Ramesh, ₹40,000)
            </button>
          )}
        </div>
        {mine.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            None yet. <Link href="/report" className="text-navy-700 underline">File a complaint</Link>.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {mine.map((c) => (
              <li key={c.ack_no}>
                <Link href={`/track/${c.ack_no}`} className="card p-4 flex items-center gap-3 hover:border-navy-500">
                  {c.golden_hour && <Siren size={18} className="text-red-600 shrink-0" aria-label="Golden Hour case" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm">{c.ack_no}</p>
                    <p className="text-sm text-slate-600 truncate">{c.subcategory}</p>
                  </div>
                  <span className="text-xs rounded-full bg-navy-50 text-navy-800 px-2 py-1 shrink-0">
                    {LADDER[c.level].short} · {LADDER[c.level].owner.split(" (")[0]}
                  </span>
                  <ArrowRight size={16} className="text-slate-400 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
