import type { HistoryPoint } from "@/lib/api";
import { CATEGORIES, shortDate } from "@/lib/format";

const W = 720;
const H = 300;
const PAD = { l: 48, r: 24, t: 32, b: 36 };

/** Widest-crack width over time, against the damage-category boundaries. */
export function HistoryChart({ points }: { points: HistoryPoint[] }) {
  const pts = points.filter((p) => p.max_width_mm != null) as (HistoryPoint & { max_width_mm: number })[];
  if (pts.length === 0) return <p className="text-steel">No measured scans yet.</p>;

  const times = pts.map((p) => new Date(p.captured_at).getTime());
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const tspan = t1 - t0 || 86400000;
  const maxW = Math.max(...pts.map((p) => p.max_width_mm));
  const nextBoundary = CATEGORIES.find((c) => c.upTo > maxW * 1.15)?.upTo ?? maxW * 1.3;
  const yMax = Math.min(nextBoundary, Math.max(maxW * 1.6, 1.2));

  const x = (t: number) => PAD.l + ((t - t0) / tspan) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const xy = pts.map((p, i) => [pts.length === 1 ? (PAD.l + W - PAD.r) / 2 : x(times[i]), y(p.max_width_mm)] as const);
  const yTicks = niceTicks(yMax);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Crack width over time">
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--hairline)" />
          <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--steel)">{v}</text>
        </g>
      ))}
      <text x={PAD.l - 8} y={14} textAnchor="end" fontSize="12" fill="var(--steel)">mm</text>

      {CATEGORIES.slice(0, -1)
        .filter((c) => c.upTo > 0.1 && c.upTo < yMax)
        .map((c, i) => {
          const above = CATEGORIES[CATEGORIES.findIndex((k) => k.upTo === c.upTo) + 1];
          return (
            <g key={c.upTo}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(c.upTo)} y2={y(c.upTo)} stroke="var(--graphite)" strokeOpacity={0.45} strokeDasharray="5 4" />
              <text x={W - PAD.r} y={y(c.upTo) - 6} textAnchor="end" fontSize="12" fill="var(--graphite)" fillOpacity={0.7} key={i}>
                {above.label} from {c.upTo} mm
              </text>
            </g>
          );
        })}

      {xy.length > 1 && (
        <path
          d={`M${xy[0][0]},${H - PAD.b} ${xy.map(([a, b]) => `L${a},${b}`).join(" ")} L${xy[xy.length - 1][0]},${H - PAD.b} Z`}
          fill="var(--survey)"
          fillOpacity={0.08}
        />
      )}
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--survey)" strokeWidth={2.5} strokeLinejoin="round" />
      {xy.map(([a, b], i) => (
        <g key={pts[i].scan_id}>
          <circle cx={a} cy={b} r={5} fill="var(--paper)" stroke="var(--survey)" strokeWidth={2.5} />
          <text x={a} y={b - 12} textAnchor="middle" fontSize="13" fontWeight={700} fill="var(--graphite)">
            {pts[i].max_width_mm.toFixed(2)}
          </text>
          <text x={a} y={H - PAD.b + 22} textAnchor="middle" fontSize="12" fill="var(--steel)">{shortDate(pts[i].captured_at)}</text>
        </g>
      ))}
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--graphite)" strokeOpacity={0.4} />
    </svg>
  );
}

function niceTicks(max: number): number[] {
  const steps = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10];
  const step = steps.find((s) => max / s <= 5) ?? 10;
  const out = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(2)));
  return out;
}
