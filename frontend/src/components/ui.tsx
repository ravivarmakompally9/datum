import Link from "next/link";
import type { RiskLevel } from "@/lib/api";
import { RISK_COLOR, RISK_LABEL } from "@/lib/format";

export function RiskTag({ level, size = "md" }: { level: RiskLevel | null | undefined; size?: "sm" | "md" | "lg" }) {
  const pad = size === "lg" ? "px-3 py-1.5 text-base" : size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm";
  if (!level) {
    return <span className={`inline-flex items-center rounded-full border border-hairline text-steel ${pad}`}>Not rated</span>;
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold text-paper ${pad}`}
      style={{ background: RISK_COLOR[level] }}
    >
      <span className="size-1.5 rounded-full bg-paper/90" aria-hidden="true" />
      {RISK_LABEL[level]} risk
    </span>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-16 text-steel" role="status">
      <span className="size-4 animate-spin rounded-full border-2 border-hairline border-t-survey" aria-hidden="true" />
      {label}…
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="my-8 rounded-lg border border-risk-critical/40 bg-paper p-5" role="alert">
      <p className="font-semibold text-risk-critical">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-3 rounded-md border border-hairline px-3 py-1.5 text-sm hover:bg-slab">
          Try again
        </button>
      )}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-sm text-steel hover:text-graphite">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      {children}
    </Link>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl bg-paper p-5 shadow-[0_1px_0_var(--hairline)] sm:p-6 ${className}`}>{children}</section>;
}
