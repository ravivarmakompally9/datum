/**
 * Datum mark: a solid letter D split by a crack. The stem is graphite, the bowl survey violet,
 * and the gap between them is the crack the app measures.
 */
export const MARK_STEM = "M3 3H11.89L10.7 8 13.4 12.6 11.56 21H3Z";
export const MARK_BOWL = "M14.22 3.28A9 9 0 0 1 14.01 20.77L15.8 12.6 13.1 8Z";

export function LogoMark({ size = 26, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path d={MARK_STEM} fill="#1d1838" />
      <path d={MARK_BOWL} fill="#6d3df2" />
    </svg>
  );
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark size={size} />
      <span className="text-[1.25rem] font-semibold tracking-[-0.035em] text-graphite">Datum</span>
    </span>
  );
}
