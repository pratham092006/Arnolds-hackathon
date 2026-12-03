// Officer, supervisor and bank console (E1-E3, B2). Uses the root layout's globals only.
import type { Metadata } from "next";
import { OfficerShell } from "@/officer/Shell";

export const metadata: Metadata = { title: "Officer console · Cyber Suraksha 2.0", robots: { index: false } };

export default function OfficerLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <OfficerShell>{children}</OfficerShell>;
}
