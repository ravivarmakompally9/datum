import type { RiskLevel, TrendStatus } from "./api";

export const RISK_ORDER: Record<RiskLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export const RISK_LABEL: Record<RiskLevel, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const RISK_ACTION: Record<RiskLevel, string> = {
  critical: "Engineer inspection now",
  high: "Engineer inspection soon",
  medium: "Rescan monthly",
  low: "Routine monitoring",
};

export const RISK_COLOR: Record<RiskLevel, string> = {
  critical: "var(--risk-critical)",
  high: "var(--risk-high)",
  medium: "var(--risk-medium)",
  low: "var(--risk-low)",
};

export function riskRank(level: RiskLevel | null | undefined): number {
  return level ? RISK_ORDER[level] : 9;
}

export function mm(value: number | null | undefined, digits = 2): string {
  return value == null ? "–" : `${value.toFixed(digits)} mm`;
}

export function signedMm(value: number | null | undefined, digits = 2): string {
  if (value == null) return "–";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "±";
  return `${sign}${Math.abs(value).toFixed(digits)} mm`;
}

export function placeName(tag: string): string {
  const s = tag.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const shortFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export const date = (iso: string) => dateFmt.format(new Date(iso));
export const shortDate = (iso: string) => shortFmt.format(new Date(iso));

export function trendText(status: TrendStatus, rate: number | null | undefined): string {
  if (status === "growing" && rate != null) return `Widening ${rate.toFixed(2)} mm a month`;
  if (status === "growing") return "Widening";
  if (status === "stable") return "Stable";
  return "Needs a second scan";
}

/** The damage scale used by the gauge (BRE Digest 251 width categories). */
export const CATEGORIES = [
  { upTo: 0.1, label: "Negligible" },
  { upTo: 1, label: "Very slight" },
  { upTo: 5, label: "Slight" },
  { upTo: 15, label: "Moderate" },
  { upTo: 25, label: "Severe" },
  { upTo: 40, label: "Very severe" },
] as const;

/** Position (0..1) of a width on the gauge: each category gets an equal share. */
export function gaugePosition(widthMm: number): number {
  const n = CATEGORIES.length;
  let lower = 0;
  for (let i = 0; i < n; i++) {
    const upper = CATEGORIES[i].upTo;
    if (widthMm <= upper) return (i + (widthMm - lower) / (upper - lower)) / n;
    lower = upper;
  }
  return 1;
}
