import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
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
};

export const viewport: Viewport = {
  themeColor: "#1d2328",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="antialiased">
        <header className="bg-graphite text-paper">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <Link href="/" className="flex items-center gap-3">
              <Mark />
              <span className="wide text-lg font-semibold tracking-tight">StructScan</span>
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <Link href="/" className="hidden rounded-md px-3 py-2 text-paper/80 sm:block hover:bg-white/10 hover:text-paper">
                Buildings
              </Link>
              <Link href="/scan" className="whitespace-nowrap rounded-md bg-paper px-3 py-2 font-semibold text-graphite hover:bg-slab">
                Scan a crack
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">{children}</main>
      </body>
    </html>
  );
}

/** A crack-monitor plate: cross-hairs with a crack running through. */
function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1" y="1" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.5" />
      <path d="M14 4v20M4 14h20" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      <path d="M6 22l5-6 3 2 4-7 4-5" fill="none" stroke="#7fa3e6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
