// SHARED root layout. Keep this minimal: each side of the app (citizen,
// officer, bank) owns its own layout inside its route group, so team members
// never need to edit this file.
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cyber Suraksha 2.0",
  description: "A guided, AI-assisted, mobile-first upgrade of India's National Cyber Crime Reporting Portal.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#0f2b57",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
