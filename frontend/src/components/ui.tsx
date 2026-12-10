import Link from "next/link";
import type { RiskLevel } from "@/lib/api";
import { RISK_COLOR, RISK_LABEL } from "@/lib/format";
import { SlowNote } from "./slow-note";

export function RiskTag({ level, size = "md" }: { level: RiskLevel | null | undefined; size?: "sm" | "md" | "lg" }) {
  const pad = size === "lg" ? "px-3.5 py-1.5 text-[0.95rem]" : size === "sm" ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-sm";
  if (!level) {
    return <span className={`inline-flex items-center rounded-full border border-hairline text-steel ${pad}`}>Not rated</span>;
  }
  const color = RISK_COLOR[level];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-semibold ${pad}`}
      style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: color }} aria-hidden="true" />
      {RISK_LABEL[level]} risk
    </span>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="py-16" role="status">
      <div className="flex items-center gap-3 text-steel">
        <span className="size-4 animate-spin rounded-full border-2 border-hairline border-t-survey" aria-hidden="true" />
        {label}…
      </div>
      <SlowNote className="mt-3 max-w-md" />
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="surface my-8 p-6" role="alert">
      <p className="font-semibold text-risk-critical">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn btn-secondary btn-sm mt-3">
          Try again
        </button>
      )}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-medium text-steel hover:text-graphite">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      {children}
    </Link>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`surface p-5 sm:p-6 ${className}`}>{children}</section>;
}
