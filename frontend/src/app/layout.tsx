import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import Link from "next/link";
import { SiteNav } from "@/components/site-nav";
import { TabBar } from "@/components/tab-bar";
import { WakeBackend } from "@/components/slow-note";
import { Logo } from "@/components/logo";
import "./globals.css";

const onest = Onest({
  subsets: ["latin"],
  variable: "--font-onest",
  display: "swap",
});

export const metadata: Metadata = {
  title: "StructScan: measure wall cracks from a photo",
  description: "Measure building cracks in millimetres from a phone photo and see which ones are widening.",
  applicationName: "StructScan",
  appleWebApp: { title: "StructScan", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f5f1ff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={onest.variable}>
      <body className="flex min-h-dvh flex-col antialiased">
        <header className="site-header sticky top-0 z-20 border-b border-hairline/70 bg-[#f5f1ff]/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:h-[4.5rem] sm:px-6">
            <Link href="/" aria-label="StructScan home" data-mesh-quiet>
              <Logo />
            </Link>
            <SiteNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-8 sm:px-6 sm:pb-16 sm:pt-12">
          {children}
        </main>
        <TabBar />
        <WakeBackend />
        <footer className="hidden px-6 pb-8 sm:block">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 border-t border-hairline pt-6 text-sm text-steel">
            <p className="max-w-xl">StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.</p>
            <p className="shrink-0">Widths follow the BRE Digest 251 damage scale</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
