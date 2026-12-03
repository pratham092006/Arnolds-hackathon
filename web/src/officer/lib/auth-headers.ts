export type StaffAuthMode = "checking" | "demo" | "session" | "error";

/** Session mode must never fall back to impersonation headers. */
export function authHeaders(mode: StaffAuthMode, as: number | null, token?: string): Record<string, string> {
  if (as === null) return {};
  if (mode === "session" && token) return { Authorization: `Bearer ${token}` };
  if (mode === "demo") return { "X-Demo-User": String(as) };
  throw new Error("Sign in to access the staff console.");
}
