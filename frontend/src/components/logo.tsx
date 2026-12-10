/** StructScan mark: a crack under a measuring crosshair. */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="#0f141c" />
      <path d="M6.5 25.5 11.2 20.4 10.2 16.8 15.6 13.6 17.4 9.2 25 6.5" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="15.6" cy="13.6" r="4.6" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1.3" />
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-[1.0625rem] font-semibold tracking-[-0.02em]">StructScan</span>
    </span>
  );
}
