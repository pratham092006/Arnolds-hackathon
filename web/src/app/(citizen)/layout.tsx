// Citizen PWA layout (owner: Pratham).
import "@/citizen/citizen.css";
import { Providers } from "@/citizen/components/Providers";
import { Header } from "@/citizen/components/Header";
import { Footer } from "@/citizen/components/Footer";

export default function CitizenLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Providers>
      <div className="min-h-screen flex flex-col">
        <Header />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
      </div>
    </Providers>
  );
}
