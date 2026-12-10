// A tell-tale: the two-plate gauge engineers fix across a crack and read at each visit.
// Here its crosshair is driven by the crack's measured opening since the first scan.
import { signedMm } from "@/lib/format";

const PX_PER_MM = 11; // drawing scale of the card
const RANGE = 10; // mm either side of zero

export function TellTale({ openingMm, since }: { openingMm: number | null; since: string | null }) {
  const W = PX_PER_MM * RANGE * 2;
  const H = 96;
  const cx = W / 2;
  const cy = H / 2;
  const shift = Math.max(-RANGE, Math.min(RANGE, openingMm ?? 0)) * PX_PER_MM;
  const ticks = Array.from({ length: RANGE * 2 + 1 }, (_, i) => i - RANGE);

  return (
    <div>
      <svg viewBox={`-14 -10 ${W + 28} ${H + 34}`} className="w-full" role="img"
        aria-label={`Tell-tale reading: opening ${signedMm(openingMm)} since the first scan`}>
        {/* Fixed plate with the millimetre grid */}
        <rect x={-8} y={-4} width={W + 16} height={H + 8} rx={6} fill="#ffffff" stroke="#c9cdc8" />
        {ticks.map((t) => (
          <line key={`v${t}`} x1={cx + t * PX_PER_MM} x2={cx + t * PX_PER_MM} y1={t % 5 === 0 ? 8 : 22} y2={t % 5 === 0 ? H - 8 : H - 22}
            stroke={t === 0 ? "#14181b" : "#8d948f"} strokeWidth={t === 0 ? 1.4 : t % 5 === 0 ? 1 : 0.5} />
        ))}
        {[-2, -1, 1, 2].map((t) => (
          <line key={`h${t}`} x1={8} x2={W - 8} y1={cy + t * PX_PER_MM * 2} y2={cy + t * PX_PER_MM * 2} stroke="#d4d8d3" strokeWidth={0.5} />
        ))}
        <line x1={8} x2={W - 8} y1={cy} y2={cy} stroke="#8d948f" strokeWidth={0.8} />
        {[-10, -5, 5, 10].map((t) => (
          <text key={`l${t}`} x={cx + t * PX_PER_MM} y={H + 18} textAnchor="middle" fontSize={10} fill="var(--steel)">{t > 0 ? `+${t}` : t}</text>
        ))}
        <text x={cx} y={H + 18} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--graphite)">0 mm</text>

        {/* Moving clear plate with the red crosshair */}
        <g style={{ transform: `translateX(${shift}px)`, transition: "transform 0.6s cubic-bezier(.3,.7,.2,1)" }} className="motion-reduce:transition-none">
          <rect x={cx - 34} y={6} width={68} height={H - 12} rx={4} fill="rgba(109,61,242,0.08)" stroke="rgba(109,61,242,0.45)" />
          <line x1={cx} x2={cx} y1={6} y2={H - 6} stroke="#d7263d" strokeWidth={2} />
          <line x1={cx - 34} x2={cx + 34} y1={cy} y2={cy} stroke="#d7263d" strokeWidth={2} />
          <circle cx={cx} cy={cy} r={4} fill="none" stroke="#d7263d" strokeWidth={1.5} />
        </g>
      </svg>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="readout whitespace-nowrap text-2xl">{signedMm(openingMm)}</span>
        <span className="text-sm text-steel">opening{since ? ` since ${since}` : ""}</span>
      </p>
      <p className="mt-1 text-xs text-steel">Sliding along the crack can&apos;t be measured from a photo, so the crosshair only moves sideways.</p>
    </div>
  );
}
