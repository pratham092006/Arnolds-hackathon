"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Bell, ShieldCheck, Timer } from "lucide-react";
import { api, BASE, PERSONAS, SUPERVISOR_ROLES, type Notification, type Persona, type Sla, utc, ago } from "@/officer/lib/api";

// ------------------------------------------------------------------ persona (demo login)

const KEY = "cs_staff_persona";
const StaffCtx = createContext<{ persona: Persona; setPersona: (id: number) => void } | null>(null);

export function StaffProvider({ children }: { children: React.ReactNode }) {
  const [id, setId] = useState<number>(PERSONAS[0].id);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(KEY));
      if (PERSONAS.some((p) => p.id === saved)) setId(saved);
    } catch {
      /* storage blocked */
    }
  }, []);
  const setPersona = useCallback((next: number) => {
    setId(next);
    try {
      localStorage.setItem(KEY, String(next));
    } catch {
      /* storage blocked */
    }
  }, []);
  const persona = PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];
  return <StaffCtx.Provider value={{ persona, setPersona }}>{children}</StaffCtx.Provider>;
}

export function useStaff() {
  const ctx = useContext(StaffCtx);
  if (!ctx) throw new Error("useStaff outside StaffProvider");
  return ctx;
}

// ------------------------------------------------------------------ polling

/** Load now, then every `ms` while the tab is visible. Re-runs when `deps` change. */
export function usePoll<T>(load: () => Promise<T>, ms: number, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  }, []);

  useEffect(() => {
    setData(null);
    refresh();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, refresh };
}

// ------------------------------------------------------------------ SLA clock

function fmt(sec: number): string {
  const s = Math.abs(Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${r}s`;
  return `${r}s`;
}

export function SlaClock({ sla, closed = false }: { sla: Sla; closed?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (closed) return <span className="text-slate-500 text-sm">Closed</span>;
  if (sla.paused) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">Paused: waiting on citizen</span>;
  if (!sla.due_at) return <span className="text-slate-500 text-sm">Monitoring only</span>;
  const left = (utc(sla.due_at).getTime() - now) / 1000;
  const tone = left <= 0 ? "bg-red-600 text-white" : left < 3600 ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-800";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>
      <Timer size={12} aria-hidden />
      {left <= 0 ? `Breached ${fmt(left)} ago` : `${fmt(left)} left${sla.phase === "ack" ? " to acknowledge" : ""}`}
    </span>
  );
}

export function GoldenTag() {
  return <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">Golden Hour</span>;
}

export function LevelTag({ level }: { level: number }) {
  const tone = ["bg-slate-100 text-slate-700", "bg-amber-100 text-amber-900", "bg-orange-100 text-orange-900", "bg-red-100 text-red-900", "bg-red-600 text-white"][level] ?? "";
  return <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${tone}`}>L{level}</span>;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
}

// ------------------------------------------------------------------ header

function Inbox({ as }: { as: number }) {
  const [open, setOpen] = useState(false);
  const { data } = usePoll<Notification[]>(() => api.notifications(as), 4000, [as]);
  const items = (data ?? []).filter((n) => n.channel === "inapp");
  const unread = items.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Alerts, ${unread} unread`}
        className="relative rounded-lg p-2 hover:bg-navy-700">
        <Bell size={18} aria-hidden />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-saffron-500 px-1 text-[10px] font-bold">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-h-96 overflow-auto rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl">
          <p className="border-b px-3 py-2 text-sm font-semibold">Alerts</p>
          {items.length === 0 && <p className="px-3 py-4 text-sm text-slate-500">No alerts.</p>}
          {items.slice(0, 30).map((n) => (
            <div key={n.id} className="border-b px-3 py-2 text-sm last:border-0">
              {n.complaint_id ? <Link href={`/officer/case/${n.complaint_id}`} className="hover:underline" onClick={() => setOpen(false)}>{n.message}</Link> : n.message}
              <p className="text-xs text-slate-500">{ago(n.created_at)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StaffHeader() {
  const { persona, setPersona } = useStaff();
  const path = usePathname();
  const nav = [
    persona.role !== "bank" && { href: "/officer", label: "My queue" },
    SUPERVISOR_ROLES.includes(persona.role) && { href: "/officer/escalations", label: "Escalations" },
    persona.role === "bank" && { href: "/bank", label: "Hold requests" },
    { href: "/dashboard", label: "Public dashboard" },
  ].filter(Boolean) as { href: string; label: string }[];

  return (
    <header className="sticky top-0 z-40 bg-navy-900 text-white">
      <div className="tricolor h-1 w-full" aria-hidden />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
        <Link href="/officer" className="flex items-center gap-2 font-semibold">
          <ShieldCheck size={20} aria-hidden /> Cyber Suraksha <span className="font-normal text-navy-200">· Police &amp; bank console</span>
        </Link>
        <nav className="flex gap-1 text-sm" aria-label="Staff">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}
              className={`rounded-lg px-3 py-1.5 ${path === n.href ? "bg-navy-700" : "hover:bg-navy-800"}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {BASE && <Inbox as={persona.id} />}
          <label htmlFor="persona" className="sr-only">Signed in as (demo)</label>
          <select id="persona" value={persona.id} onChange={(e) => setPersona(Number(e.target.value))}
            className="max-w-56 rounded-lg border border-navy-600 bg-navy-800 px-2 py-1.5 text-sm">
            {PERSONAS.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.role.replace("_", " ")})</option>
            ))}
          </select>
        </div>
      </div>
      <p className="mx-auto max-w-7xl px-4 pb-2 text-xs text-navy-200">{persona.title}</p>
    </header>
  );
}

export function NeedsApi() {
  if (BASE) return null;
  return (
    <p role="alert" className="mx-auto mt-6 max-w-3xl rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      The staff console needs the API. Start it (<code>cd api &amp;&amp; uv run uvicorn app.main:app</code>) and run the web app with{" "}
      <code>NEXT_PUBLIC_API_URL=http://localhost:8000</code>.
    </p>
  );
}
