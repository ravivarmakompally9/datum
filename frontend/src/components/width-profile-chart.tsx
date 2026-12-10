import type { WidthProfile } from "@/lib/api";

const W = 640;
const H = 230;
const PAD = { l: 44, r: 20, t: 20, b: 44 };

/** The darkness sampled straight across the crack at its widest point, and the half-depth width read from it. */
export function WidthProfileChart({ profile }: { profile: WidthProfile }) {
  const mm = profile.px_per_mm ? 1 / profile.px_per_mm : null;
  const xs = profile.t_px.map((t) => (mm ? t * mm : t));
  const ys = profile.darkness;
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const yMin = Math.min(profile.baseline, ...ys);
  const yMax = Math.max(...ys);
  const span = yMax - yMin || 1;
  const X = (v: number) => PAD.l + ((v - x0) / (x1 - x0 || 1)) * (W - PAD.l - PAD.r);
  const Y = (v: number) => H - PAD.b - ((v - yMin) / span) * (H - PAD.t - PAD.b) * 0.92;
  const left = mm ? profile.left_px * mm : profile.left_px;
  const right = mm ? profile.right_px * mm : profile.right_px;
  const unit = mm ? "mm" : "px";
  const width = mm ? profile.width_mm ?? profile.width_px * mm : profile.width_px;
  const points = xs.map((x, i) => `${X(x).toFixed(1)},${Y(ys[i]).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Width read from the darkness profile: ${width.toFixed(2)} ${unit}`}>
      <rect x={X(left)} y={PAD.t} width={X(right) - X(left)} height={H - PAD.t - PAD.b} fill="var(--survey)" fillOpacity={0.1} />
      <line x1={PAD.l} x2={W - PAD.r} y1={Y(profile.baseline)} y2={Y(profile.baseline)} stroke="var(--steel)" strokeDasharray="4 4" />
      <text x={W - PAD.r} y={Y(profile.baseline) - 6} textAnchor="end" fontSize="14" fill="var(--steel)">wall level</text>
      <line x1={PAD.l} x2={W - PAD.r} y1={Y(profile.half)} y2={Y(profile.half)} stroke="var(--risk-high)" strokeDasharray="4 4" />
      <text x={W - PAD.r} y={Y(profile.half) - 6} textAnchor="end" fontSize="14" fill="var(--risk-high)">half depth</text>
      <polyline points={points} fill="none" stroke="var(--survey)" strokeWidth={2.5} strokeLinejoin="round" />
      {[left, right].map((v) => (
        <line key={v} x1={X(v)} x2={X(v)} y1={PAD.t} y2={H - PAD.b} stroke="var(--graphite)" strokeWidth={1.5} />
      ))}
      <text x={(X(left) + X(right)) / 2} y={PAD.t + 14} textAnchor="middle" fontSize="17" fontWeight={700} fill="var(--graphite)">
        {width.toFixed(2)} {unit}
      </text>
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--graphite)" strokeOpacity={0.4} />
      {niceTicks(x0, x1).map((v) => (
        <text key={v} x={X(v)} y={H - PAD.b + 18} textAnchor="middle" fontSize="14" fill="var(--steel)">{v}</text>
      ))}
      <text x={(PAD.l + W - PAD.r) / 2} y={H - 6} textAnchor="middle" fontSize="14" fill="var(--steel)">
        Distance across the crack ({unit})
      </text>
      <text x={14} y={PAD.t + 4} fontSize="14" fill="var(--steel)">Darker</text>
    </svg>
  );
}

function niceTicks(a: number, b: number): number[] {
  const span = b - a;
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => span / s <= 8) ?? 100;
  const out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Number(v.toFixed(2)));
  return out;
}
