"use client";

import { useEffect, useState } from "react";
import type { Persona, Role } from "./api";
import { BASE, SUPERVISOR_ROLES } from "./api";
import { sessionClient } from "./session";

const STAFF_ROLES: Role[] = ["io", "bank", ...SUPERVISOR_ROLES];

export function useStaffSession() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<{ token: string; persona?: Persona; error?: string } | null>(null);
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  useEffect(() => {
    const client = sessionClient();
    if (!client) { setReady(true); return; }
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setToken(session?.access_token ?? null);
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!token || !BASE) return;
    const controller = new AbortController();
    fetch(`${BASE}/me`, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Your account is not authorised for the staff console.");
        const user = await response.json();
        if (!STAFF_ROLES.includes(user.role)) throw new Error("A staff account is required.");
        if (!controller.signal.aborted) setResult({ token, persona: {
          id: user.id, name: user.name, role: user.role, title: user.role.replaceAll("_", " "),
        } });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ token, error: error.message });
      });
    return () => controller.abort();
  }, [token]);

  const current = result?.token === token ? result : null;
  return {
    configured,
    persona: token ? current?.persona ?? null : null,
    loading: configured && (!ready || Boolean(token && !current)),
    error: token ? current?.error ?? null : null,
    async signIn(email: string, password: string) {
      const client = sessionClient();
      if (!client) throw new Error("Staff sign-in is not configured.");
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    async signOut() {
      const client = sessionClient();
      // Clear private UI immediately, including if the network is unavailable.
      setToken(null);
      setResult(null);
      if (client) await client.auth.signOut({ scope: "local" });
    },
  };
}
