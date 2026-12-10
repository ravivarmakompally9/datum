/** StructScan mark: a hairline crack with a width gauge across it. No tile, just the line. */
export function LogoMark({ size = 26, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        d="M2.5 20.5 7.2 16.6 6.6 13.4 11.4 11.2 12.8 7.6 21.5 3.5"
        fill="none"
        stroke="#6d3df2"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.4 8.4 13.4 14.2" stroke="#1d1838" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark size={size} />
      <span className="text-[1.2rem] font-semibold tracking-[-0.035em] text-graphite">StructScan</span>
    </span>
  );
}
