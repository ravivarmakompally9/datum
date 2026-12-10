"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

/** Which top-level section a page belongs to. A scan result and its steps sit under Buildings. */
export function sectionOf(path: string): "home" | "buildings" | "scan" | null {
  if (path === "/") return "home";
  if (path === "/scan") return "scan";
  if (path.startsWith("/buildings") || path.startsWith("/scans/")) return "buildings";
  return null;
}

const LINKS = [
  { href: "/buildings", label: "Buildings", section: "buildings" },
  { href: "/scan", label: "Scan a crack", section: "scan" },
] as const;

export function SiteNav() {
  return (
    <Suspense fallback={<NavLinks path="" />}>
      <ActiveNav />
    </Suspense>
  );
}

function ActiveNav() {
  return <NavLinks path={usePathname()} />;
}

function NavLinks({ path }: { path: string }) {
  return (
    <nav className="hidden items-center gap-7 sm:flex" aria-label="Main">
      {LINKS.map((l) => {
        const on = sectionOf(path) === l.section;
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`text-base font-medium underline-offset-[7px] transition-colors ${
              on ? "text-graphite underline decoration-survey decoration-2" : "text-steel hover:text-graphite"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function CameraIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h2l1.2-1.6A1 1 0 0 1 8.5 3h3a1 1 0 0 1 .8.4L13.5 5h2A1.5 1.5 0 0 1 17 6.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-8Z" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="10" cy="10.5" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function ArrowIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.5 11.5 11.5 4.5M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
