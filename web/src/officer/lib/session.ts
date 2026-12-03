import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authHeaders, type StaffAuthMode } from "./auth-headers";

let client: SupabaseClient | null = null;
let mode: StaffAuthMode = "checking";

export function setStaffAuthMode(next: StaffAuthMode) {
  mode = next;
}

export function sessionClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || typeof window === "undefined") return null;
  try {
    if (!client) client = createClient(url, key, {
      auth: { storage: window.sessionStorage, storageKey: "cs_staff_auth",
        persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  } catch {
    return null;
  }
  return client;
}

export async function staffHeaders(as: number | null): Promise<Record<string, string>> {
  if (as === null) return {};
  let token: string | undefined;
  if (mode === "session") {
    const supabase = sessionClient();
    if (supabase) {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      token = data.session?.access_token;
    }
  }
  return authHeaders(mode, as, token);
}
