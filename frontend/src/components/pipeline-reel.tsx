"use client";

import { useEffect, useState } from "react";
import type { Scan } from "@/lib/api";
import sample from "@/lib/sample.json";

const scan = sample.scan as unknown as Scan;
const STEPS = (scan.stages ?? []).filter((s) => s.image_url);
const STEP_MS = 3200;

/** The step's own description, cut at a sentence end once it says enough (about 70 characters). */
function lead(text: string): string {
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  let out = "";
  for (const s of sentences) {
    out += s;
    if (out.length >= 70) break;
  }
  return out.trim();
}

/** The server's own step pictures from a real scan, played in order. */
export function PipelineReel() {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    // People who ask for reduced motion step through it themselves.
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % STEPS.length), STEP_MS);
    return () => clearTimeout(t);
  }, [auto, index]);

  const step = STEPS[index];
  const pick = (i: number) => {
    setIndex(i);
    setAuto(false);
  };

  return (
    <div className="surface grid overflow-hidden lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <div className="border-b border-hairline p-3 sm:p-4 lg:border-b-0 lg:border-r">
        <div className="relative aspect-[2016/672] overflow-hidden rounded-xl bg-void">
          {STEPS.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={s.key}
              src={s.image_url!}
              alt={i === index ? `${s.title}: picture from this step` : ""}
              aria-hidden={i !== index}
              className="absolute inset-0 h-full w-full object-contain transition-opacity duration-500"
              style={{ opacity: i === index ? 1 : 0 }}
            />
          ))}
        </div>
        <div className="px-1 pb-1 pt-4 sm:px-2">
          <p className="text-sm text-steel">Step {index + 1} of {STEPS.length}</p>
          <p className="mt-1 text-lg font-semibold tracking-[-0.01em]">{step.title}</p>
          <p className="mt-1 max-w-2xl leading-relaxed text-steel">{lead(step.summary)}</p>
          {step.metrics.length > 0 && (
            <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
              {step.metrics.slice(0, 3).map((m) => (
                <div key={m.label}>
                  <dt className="text-xs text-steel">{m.label}</dt>
                  <dd className="text-sm font-medium">{m.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>

      <ol className="p-2 sm:p-3" aria-label="Pipeline steps">
        {STEPS.map((s, i) => {
          const on = i === index;
          return (
            <li key={s.key}>
              <button
                onClick={() => pick(i)}
                aria-current={on ? "step" : undefined}
                className={`relative flex w-full items-center gap-3 overflow-hidden rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  on ? "bg-survey-tint font-medium text-graphite" : "text-steel hover:text-graphite"
                }`}
              >
                <span className={`w-5 shrink-0 tabular-nums ${on ? "font-semibold text-survey" : "text-steel/70"}`}>{i + 1}</span>
                <span className="flex-1">{s.title}</span>
                <span className="shrink-0 text-xs tabular-nums text-steel">{s.duration_ms < 1 ? "<1" : Math.round(s.duration_ms)} ms</span>
                {on && auto && (
                  <span
                    key={index}
                    className="absolute bottom-0 left-0 h-0.5 bg-survey"
                    style={{ animation: `stage-progress ${STEP_MS}ms linear forwards` }}
                  />
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
