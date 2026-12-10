"use client";

import type { Scan } from "@/lib/api";

/** The perspective-corrected photo with every crack outlined. Tap a crack to select it. */
export function CrackImage({ scan, selected, onSelect }: {
  scan: Scan;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const { width: w, height: h } = scan.image;
  const stroke = Math.max(2, Math.round(Math.max(w, h) / 500));
  const label = Math.max(14, Math.round(Math.max(w, h) / 70));

  return (
    <div className="relative overflow-hidden rounded-xl bg-void">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={scan.image.rectified_url} alt="Photo of the wall, corrected to face-on" className="block h-auto w-full" />
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 h-full w-full" role="group" aria-label="Detected cracks">
        <rect width={w} height={h} fill="rgba(12,19,34,0.32)" pointerEvents="none" />
        {scan.scale.reference_polygon && (
          <polygon
            points={scan.scale.reference_polygon.map((p) => p.join(",")).join(" ")}
            fill="none"
            stroke="#ffffff"
            strokeOpacity={0.85}
            strokeWidth={stroke}
            strokeDasharray={`${stroke * 4} ${stroke * 3}`}
            pointerEvents="none"
          />
        )}
        {scan.cracks.map((c) => {
          const on = c.id === selected;
          const [bx, by] = c.bbox;
          const anchor = c.widest_point ?? [bx, by];
          return (
            <g
              key={c.id}
              role="button"
              tabIndex={0}
              aria-label={`Crack ${c.id}${c.width_max_mm != null ? `, ${c.width_max_mm.toFixed(2)} mm wide` : ""}`}
              aria-pressed={on}
              onClick={() => onSelect(c.id)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(c.id)}
              className="cursor-pointer outline-none"
            >
              {/* Generous invisible hit area: hairline cracks are too thin to tap. */}
              <polygon
                points={c.polygon.map((p) => p.join(",")).join(" ")}
                fill="transparent"
                stroke="transparent"
                strokeWidth={stroke * 14}
                strokeLinejoin="round"
                pointerEvents="all"
              />
              <polygon
                points={c.polygon.map((p) => p.join(",")).join(" ")}
                pointerEvents="none"
                fill={on ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.18)"}
                stroke={on ? "#ffffff" : "rgba(255,255,255,0.6)"}
                strokeWidth={on ? stroke * 1.4 : stroke}
                strokeLinejoin="round"
              />
              {on && c.widest_point && (
                <circle cx={c.widest_point[0]} cy={c.widest_point[1]} r={stroke * 4} fill="none" stroke="#fff" strokeWidth={stroke} />
              )}
              <g transform={`translate(${anchor[0] + label * 0.6}, ${anchor[1] - label * 0.9})`} pointerEvents="none">
                <rect x={0} y={-label} width={label * 1.6} height={label * 1.35} rx={label * 0.3} fill={on ? "#ffffff" : "#0f141c"} />
                <text x={label * 0.8} y={-label * 0.08} fontSize={label} fontWeight={600} fill={on ? "#0f141c" : "#fff"} textAnchor="middle">
                  {c.id}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
