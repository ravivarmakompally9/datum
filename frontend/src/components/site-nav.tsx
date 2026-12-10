"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/", label: "Overview", match: (p: string) => p === "/" },
  { href: "/buildings", label: "Buildings", match: (p: string) => p.startsWith("/buildings") },
];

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
    <nav className="hidden items-center gap-2 sm:flex" aria-label="Main">
      <div className="flex items-center rounded-full border border-hairline bg-paper p-1">
        {LINKS.map((l) => {
          const on = l.match(path);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={on ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                on ? "bg-graphite text-paper" : "text-steel hover:text-graphite"
              }`}
            >
              {l.label}
            </Link>
          );
        })}
      </div>
      <Link href="/scan" className="btn btn-primary btn-sm ml-2" aria-current={path === "/scan" ? "page" : undefined}>
        <CameraIcon />
        Scan a crack
      </Link>
    </nav>
  );
}

export function CameraIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h2l1.2-1.6A1 1 0 0 1 8.5 3h3a1 1 0 0 1 .8.4L13.5 5h2A1.5 1.5 0 0 1 17 6.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5v-8Z" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="10" cy="10.5" r="3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
