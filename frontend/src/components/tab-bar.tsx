"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { CameraIcon, sectionOf } from "./site-nav";

/** Phone-only bottom navigation, like a native app. Hidden on the scan form, which has its own action bar. */
export function TabBar() {
  return (
    <Suspense fallback={null}>
      <Tabs />
    </Suspense>
  );
}

function Tabs() {
  const path = usePathname();
  if (path === "/scan") return null;
  const home = sectionOf(path) === "home";
  const buildings = sectionOf(path) === "buildings";

  return (
    <nav
      aria-label="App"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/70 bg-[#f5f1ff]/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] text-graphite backdrop-blur-md sm:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-3 items-center">
        <Tab href="/" label="Home" on={home} icon={<HomeIcon filled={home} />} />
        <div className="flex justify-center">
          <Link
            href="/scan"
            aria-label="Scan a crack"
            className="grid size-12 place-items-center rounded-full bg-survey text-white active:scale-95"
          >
            <CameraIcon size={24} />
          </Link>
        </div>
        <Tab href="/buildings" label="Buildings" on={buildings} icon={<BuildingIcon filled={buildings} />} />
      </div>
    </nav>
  );
}

function Tab({ href, label, on, icon }: { href: string; label: string; on: boolean; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex flex-col items-center gap-1 text-[0.7rem] font-medium ${on ? "text-graphite" : "text-steel"}`}
    >
      {icon}
      {label}
    </Link>
  );
}

function HomeIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BuildingIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M15 9h3a1 1 0 0 1 1 1v10M3 20h18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 8h3M8.5 11.5h3M8.5 15h3" stroke={filled ? "var(--paper)" : "currentColor"} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
