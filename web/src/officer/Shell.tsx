"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Building2, Gavel, Landmark, ListChecks, LogOut, ShieldAlert, UserCog } from "lucide-react";
import { call, DEMO_PERSONAS, getPersona, ROLE_LABEL, setPersona as savePersona, SUPERVISORS, type Me, type Note, type OfficerOut } from "./api";

interface Ctx {
  me: Me | null;
  switchTo: (id: number | null) => void;
}
const OfficerCtx = createContext<Ctx>({ me: null, switchTo: () => undefined });
export const useOfficer = () => useContext(OfficerCtx);

function PersonaPicker({ onPick }: { onPick: (id: number) => void }) {
  const [people, setPeople] = useState<Me[]>([]);
  const [err, setErr] = useState("");
  const [custom, setCustom] = useState("");
  const [ios, setIos] = useState<OfficerOut[]>([]);

  useEffect(() => {
    // Every investigating officer, listed by the I4C admin persona (sees all stations).
    call<OfficerOut[]>("/officer/officers", { as: 34 }).then((r) => setIos([...r].sort((a, b) => b.open_cases - a.open_cases))).catch(() => setIos([]));
  }, []);

  useEffect(() => {
    Promise.all(DEMO_PERSONAS.map((id) => call<Me>("/me", { as: id }).catch(() => null)))
      .then((r) => {
        const ok = r.filter((x): x is Me => !!x);
        setPeople(ok);
        if (!ok.length) setErr("Could not reach the API or no seeded officers. Run `uv run python -m app.seed` in api/.");
      });
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-2xl font-bold text-navy-900">Sign in as an officer</h1>
      <p className="mt-1 text-slate-600">Demo login: pick a seeded persona. Production uses phone OTP.</p>
      {err && <p className="mt-4 rounded-lg bg-red-50 text-red-800 p-3 text-sm">{err}</p>}
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {people.map((p) => (
          <li key={p.id}>
            <button
              onClick={() => onPick(p.id)}
              className="w-full text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-indigo-400 hover:bg-indigo-50 hover:shadow-sm"
            >
              <span className="flex items-center gap-2 font-semibold text-navy-900">
                {p.role === "bank" ? <Landmark size={18} aria-hidden /> : <UserCog size={18} aria-hidden />} {p.name}
              </span>
              <span className="text-sm text-slate-600">{ROLE_LABEL[p.role]}</span>
            </button>
          </li>
        ))}
      </ul>
      {ios.length > 0 && (
        <details className="mt-6 rounded-xl border border-slate-200 bg-white">
          <summary className="cursor-pointer px-4 py-3 font-semibold text-navy-900">All investigating officers ({ios.length})</summary>
          <p className="px-4 text-xs text-slate-600">New complaints go to the least-loaded station. The citizen&apos;s tracker shows which station owns their case.</p>
          <ul className="p-2 grid sm:grid-cols-2 gap-1">
            {ios.map((o) => (
              <li key={o.id}>
                <button onClick={() => onPick(o.id)} className="w-full text-left rounded-lg px-3 py-2 text-sm hover:bg-slate-50">
                  <span className="font-medium">{o.name}</span> <span className="text-slate-600">· {o.station_name} · {o.open_cases} open</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <form
        className="mt-6 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (/^\d+$/.test(custom)) onPick(Number(custom));
        }}
      >
        <label className="text-sm">
          <span className="block text-slate-600">Other user ID</span>
          <input value={custom} onChange={(e) => setCustom(e.target.value)} inputMode="numeric" className="mt-1 w-32 rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <button className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">Use</button>
      </form>
    </div>
  );
}

function Inbox() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => call<Note[]>("/notifications").then((n) => alive && setNotes(n)).catch(() => undefined);
    load();
    const id = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  const unread = notes.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Inbox, ${unread} unread`} className="relative p-2 rounded-lg hover:bg-white/10">
        <Bell size={18} aria-hidden />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-[11px] font-bold grid place-items-center">{unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-auto rounded-xl bg-white text-slate-800 shadow-xl border border-slate-200 z-50">
          {notes.length === 0 && <p className="p-4 text-sm text-slate-600">No notifications.</p>}
          {notes.slice(0, 30).map((n) => (
            <button
              key={n.id}
              onClick={() => {
                call(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined);
                setNotes((p) => p.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
                if (n.complaint_id) window.location.href = `/officer/cases/${n.complaint_id}`;
              }}
              className={`block w-full text-left px-4 py-3 border-b border-slate-100 text-sm hover:bg-slate-50 ${n.read ? "" : "bg-navy-50"}`}
            >
              {n.message}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function OfficerShell({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const path = usePathname();

  const switchTo = useCallback((id: number | null) => {
    savePersona(id);
    setMe(null);
    if (id == null) return;
    call<Me>("/me", { as: id }).then(setMe).catch(() => savePersona(null));
  }, []);

  useEffect(() => {
    const id = getPersona();
    if (id == null) setReady(true);
    else
      call<Me>("/me", { as: id })
        .then(setMe)
        .catch(() => savePersona(null))
        .finally(() => setReady(true));
  }, []);

  const nav = !me
    ? []
    : me.role === "bank"
      ? [{ href: "/bank", label: "Hold requests", icon: Landmark }]
      : [
          { href: "/officer", label: "My queue", icon: ListChecks },
          ...(SUPERVISORS.includes(me.role)
            ? [
                { href: "/officer/escalations", label: "Escalations", icon: ShieldAlert },
                { href: "/officer/accountability", label: "Accountability", icon: Gavel },
              ]
            : []),
        ];

  return (
    <OfficerCtx.Provider value={{ me, switchTo }}>
      <div className="min-h-screen flex flex-col bg-portal-mist">
        <header className="border-b-2 border-indigo-400 bg-portal-ink text-white shadow-sm">
          <div className="mx-auto max-w-7xl px-4 h-14 flex items-center gap-4">
            <Link href={me?.role === "bank" ? "/bank" : "/officer"} className="flex items-center gap-2 font-semibold">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500"><Building2 size={17} aria-hidden /></span> Cyber Suraksha <span className="hidden sm:inline text-navy-100 font-normal">· Officer console</span>
            </Link>
            <nav className="flex gap-1 text-sm" aria-label="Officer">
              {nav.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${path === href ? "bg-white/15" : "hover:bg-white/10"}`}>
                  <Icon size={16} aria-hidden /> <span className="hidden sm:inline">{label}</span>
                </Link>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-2 text-sm">
              {me && <Inbox key={me.id} />}
              {me && (
                <span className="hidden md:block text-right leading-tight">
                  <span className="block font-semibold">{me.name}</span>
                  <span className="block text-xs text-navy-100">{ROLE_LABEL[me.role]}</span>
                </span>
              )}
              {me && (
                <button onClick={() => switchTo(null)} className="p-2 rounded-lg hover:bg-white/10" aria-label="Switch officer">
                  <LogOut size={18} aria-hidden />
                </button>
              )}
            </div>
          </div>
        </header>
        <main className="flex-1">
          {!ready ? null : me ? (
            me.role === "citizen" ? (
              <p className="mx-auto max-w-2xl p-8">This is a citizen account. <button className="underline" onClick={() => switchTo(null)}>Pick an officer</button>.</p>
            ) : (
              children
            )
          ) : (
            <PersonaPicker onPick={switchTo} />
          )}
        </main>
      </div>
    </OfficerCtx.Provider>
  );
}
