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
    <figure className="overflow-hidden rounded-2xl bg-paper shadow-[0_1px_0_var(--hairline),0_12px_32px_-16px_rgba(29,35,40,0.25)]">
      <figcaption className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-3 text-sm">
        <span className="font-semibold">Sample result</span>
        <span className="text-steel">Stair wall, a 42-year-old building</span>
      </figcaption>

      <div className="p-3 pb-0">
        <CrackImage scan={scan} selected={crack.id} onSelect={setSelected} />
      </div>

      <div className="space-y-5 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-steel">{widest ? "Widest crack" : `Crack ${crack.id}`}</p>
            <p className="readout text-5xl sm:text-6xl">
              {crack.width_max_mm!.toFixed(2)}
              <span className="ml-1.5 text-xl font-semibold text-steel" style={{ fontVariationSettings: '"wdth" 100' }}>mm</span>
            </p>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <RiskTag level={level} size="md" />
            <span className="text-sm font-semibold">{RISK_ACTION[level]}</span>
          </div>
        </div>

        <CrackGauge width={crack.width_max_mm!} previous={widest ? scan.growth?.previous_max_width_mm : null} />

        <div>
          <p className="text-sm text-steel">Same crack, scanned every month</p>
          <ol className="mt-2 grid grid-cols-4 gap-1.5">
            {history.map((h, i) => {
              const last = i === history.length - 1;
              return (
                <li key={h.date} className={`rounded-md px-2 py-2 ${last ? "bg-risk-critical text-paper" : "bg-slab"}`}>
                  <span className={`block text-xs ${last ? "text-paper/80" : "text-steel"}`}>{shortDate(h.date)}</span>
                  <span className="readout block text-lg">{h.width.toFixed(2)}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-sm font-semibold text-risk-critical">Widening about 1 mm a month: call a structural engineer.</p>
        </div>
      </div>
    </figure>
  );
}
