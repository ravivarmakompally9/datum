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

  const max = Math.max(...history.map((h) => h.width));

  return (
    <figure className="surface flex h-full flex-col overflow-hidden">
      <figcaption className="flex items-center justify-between gap-3 px-5 pt-5 text-sm sm:px-6">
        <span className="font-semibold">Sample result</span>
        <span className="hidden text-steel sm:inline">Stair wall, 42-year-old building</span>
      </figcaption>

      <div className="px-3 pt-4 sm:px-4">
        <CrackImage scan={scan} selected={crack.id} onSelect={setSelected} />
      </div>

      <div className="flex flex-1 flex-col gap-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-steel">{widest ? "Widest crack" : `Crack ${crack.id}`}</p>
            <p className="readout mt-2 text-[3rem] sm:text-[3.75rem]">
              {crack.width_max_mm!.toFixed(2)}
              <span className="ml-1.5 text-xl tracking-normal text-steel">mm</span>
            </p>
          </div>
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <RiskTag level={level} size="md" />
            <span className="text-sm text-steel">{RISK_ACTION[level]}</span>
          </div>
        </div>

        <CrackGauge width={crack.width_max_mm!} previous={widest ? scan.growth?.previous_max_width_mm : null} />

        <div className="tile mt-auto p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold">Same crack, every month</p>
            <p className="whitespace-nowrap text-sm font-semibold text-risk-critical">+1 mm a month</p>
          </div>
          <ol className="mt-4 grid h-32 grid-cols-4 items-end gap-2.5">
            {history.map((h, i) => {
              const last = i === history.length - 1;
              return (
                <li key={h.date} className="flex h-full flex-col justify-end">
                  <span className="text-sm font-medium">{h.width.toFixed(2)}</span>
                  <span
                    className={`mt-1 block rounded-md ${last ? "bg-graphite" : "bg-[#c5cbd5]"}`}
                    style={{ height: `${Math.max(8, (h.width / max) * 70)}%` }}
                  />
                  <span className="mt-1.5 text-xs text-steel">{shortDate(h.date)}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </figure>
  );
}
