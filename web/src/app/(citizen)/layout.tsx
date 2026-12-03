// Citizen PWA layout (owner: Pratham).
import type { Metadata } from "next";
import "@/citizen/citizen.css";
import { Providers } from "@/citizen/components/Providers";
import { Header } from "@/citizen/components/Header";
import { Footer } from "@/citizen/components/Footer";
import { PwaSupport } from "@/citizen/components/PwaSupport";

// Nested metadata merges with the root layout's, so the shared root stays untouched.
export const metadata: Metadata = {
  title: "Cyber Suraksha 2.0 · Report cyber crime",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "Cyber Suraksha", statusBarStyle: "default" },
};

export default function CitizenLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Providers>
      <div className="citizen-shell min-h-screen flex flex-col">
        <PwaSupport />
        <Header />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
      </div>
    </Providers>
  );
}
