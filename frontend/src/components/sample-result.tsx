"use client";

import { useState } from "react";
import type { Scan } from "@/lib/api";
import { RISK_ACTION, shortDate } from "@/lib/format";
import sample from "@/lib/sample.json";
import { CrackGauge } from "./crack-gauge";
import { CrackImage } from "./crack-image";
import { RiskTag } from "./ui";

const scan = sample.scan as unknown as Scan;
const history = sample.history;

/** A real StructScan output, bundled so the home screen shows it instantly. */
export function SampleResult() {
  const [selected, setSelected] = useState(1);
  const crack = scan.cracks.find((c) => c.id === selected) ?? scan.cracks[0];
  const widest = crack.id === 1;
  const level = scan.risk!.level;

  return (
    <figure className="surface overflow-hidden shadow-[0_24px_48px_-28px_rgba(20,24,27,0.35)]">
      <figcaption className="flex items-center justify-between gap-3 px-5 pt-4 text-sm">
        <span className="font-semibold">Sample result</span>
        <span className="text-steel">Stair wall, 42-year-old building</span>
      </figcaption>

      <div className="px-3 pt-3">
        <CrackImage scan={scan} selected={crack.id} onSelect={setSelected} />
      </div>

      <div className="space-y-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-steel">{widest ? "Widest crack" : `Crack ${crack.id}`}</p>
            <p className="readout mt-1 text-[3.25rem] sm:text-[4rem]">
              {crack.width_max_mm!.toFixed(2)}
              <span className="ml-1.5 text-xl font-semibold text-steel" style={{ fontVariationSettings: '"wdth" 100' }}>mm</span>
            </p>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <RiskTag level={level} size="md" />
            <span className="text-sm font-medium text-steel">{RISK_ACTION[level]}</span>
          </div>
        </div>

        <CrackGauge width={crack.width_max_mm!} previous={widest ? scan.growth?.previous_max_width_mm : null} />

        <div>
          <p className="text-sm text-steel">Same crack, scanned every month</p>
          <ol className="mt-2.5 grid grid-cols-4 gap-2">
            {history.map((h, i) => {
              const last = i === history.length - 1;
              return (
                <li
                  key={h.date}
                  className={`rounded-xl px-3 py-2.5 ${last ? "text-risk-critical" : "bg-slab"}`}
                  style={last ? { background: "color-mix(in srgb, var(--risk-critical) 10%, white)" } : undefined}
                >
                  <span className={`block text-xs ${last ? "" : "text-steel"}`}>{shortDate(h.date)}</span>
                  <span className="readout block text-lg">{h.width.toFixed(2)}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-sm font-semibold text-risk-critical">Widening about 1 mm a month: call a structural engineer.</p>
        </div>
      </div>
    </figure>
  );
}
