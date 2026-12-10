import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/site-nav";
import { TabBar } from "@/components/tab-bar";
import { WakeBackend } from "@/components/slow-note";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "StructScan · Crack monitoring",
  description: "Measure building cracks in millimetres from a phone photo and see which ones are widening.",
  applicationName: "StructScan",
  appleWebApp: { title: "StructScan", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f1f2ef",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="flex min-h-dvh flex-col antialiased">
        <header className="sticky top-0 z-20 border-b border-hairline/70 bg-concrete/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl sm:h-16 items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5" aria-label="StructScan home">
              <Mark />
              <span className="wide text-[1.05rem] font-bold">StructScan</span>
            </Link>
            <SiteNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pb-16 sm:pt-10">
          {children}
        </main>
        <TabBar />
        <WakeBackend />
        <footer className="hidden border-t border-hairline/70 sm:block">
          <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-6 text-sm text-steel sm:flex-row sm:justify-between sm:px-6">
            <p>StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.</p>
            <p className="shrink-0">Widths follow the BRE Digest 251 damage scale.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}

/** A crack-monitor plate: cross-hairs with a crack running through. */
function Mark() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <rect width="30" height="30" rx="9" fill="var(--graphite)" />
      <path d="M15 6v18M6 15h18" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1" />
      <path d="M8 22l4.5-5.5 3 2 3.5-6.5 3-3.5" fill="none" stroke="#7d9cf0" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
