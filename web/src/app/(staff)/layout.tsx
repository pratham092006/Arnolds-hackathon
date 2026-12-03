// Staff side: police officers, supervisors, the bank console and the public dashboard.
// Built against the API only (no mock); see src/officer/lib/api.ts.
import type { Metadata } from "next";
import "@/officer/officer.css";
import { NeedsApi, StaffHeader, StaffProvider } from "@/officer/components/Staff";

export const metadata: Metadata = {
  title: "Cyber Suraksha 2.0 · Police & bank console",
};

export default function StaffLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <StaffProvider>
      <div className="min-h-screen bg-slate-50">
        <StaffHeader />
        <NeedsApi />
        <main id="main" className="mx-auto max-w-7xl px-4 py-6">
          {children}
        </main>
      </div>
    </StaffProvider>
  );
}
