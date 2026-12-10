"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useRef, useState } from "react";
import type { RiskLevel, Scan, Stage, StageStatus, WidthProfile } from "@/lib/api";
import { date, placeName, RISK_ACTION } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { BackLink, ErrorNote, Loading, RiskTag } from "./ui";
import { WidthProfileChart } from "./width-profile-chart";

const STEP_MS = 5200;

const STATUS: Record<StageStatus, { label: string; dot: string; text: string }> = {
  ok: { label: "Done", dot: "bg-risk-low", text: "text-risk-low" },
  warn: { label: "Needs attention", dot: "bg-risk-medium", text: "text-risk-medium" },
  fail: { label: "Not possible", dot: "bg-risk-critical", text: "text-risk-critical" },
  skip: { label: "Nothing to do", dot: "bg-hairline", text: "text-steel" },
};

function duration(stage: Stage, stages: Stage[]): string {
  const withKey = stage.details?.timed_with as string | undefined;
  if (withKey) {
    const i = stages.findIndex((s) => s.key === withKey);
    return i >= 0 ? `timed with step ${i + 1}` : "timed with another step";
  }
  return stage.duration_ms < 1 ? "under 1 ms" : `${Math.round(stage.duration_ms)} ms`;
}

export function PipelineView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const router = useRouter();
  const { data: scan, error, reload } = useApi<Scan>(`/scans/${encodeURIComponent(id)}`);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(search.get("autoplay") === "1");
  const [tick, setTick] = useState(0);
  const autoplayed = useRef(search.get("autoplay") === "1");

  const stages = scan?.stages ?? [];
  const last = stages.length - 1;
  const resultHref = `/scans/${encodeURIComponent(id)}`;

  const go = useCallback((i: number) => {
    setIndex(Math.max(0, Math.min(last, i)));
    setTick((t) => t + 1);
  }, [last]);

  useEffect(() => {
    if (!playing || stages.length === 0) return;
    const t = setTimeout(() => {
      if (index < last) go(index + 1);
      else if (autoplayed.current) router.push(resultHref);
      else setPlaying(false);
    }, index === last ? STEP_MS + 1500 : STEP_MS);
    return () => clearTimeout(t);
  }, [playing, index, last, go, router, resultHref, stages.length, tick]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight") { setPlaying(false); go(index + 1); }
      if (e.key === "ArrowLeft") { setPlaying(false); go(index - 1); }
      if (e.key === " ") { e.preventDefault(); setPlaying((p) => !p); setTick((t) => t + 1); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go]);

  if (error) return <ErrorNote message={error.message} onRetry={reload} />;
  if (!scan) return <Loading label="Loading the measurement steps" />;
  if (stages.length === 0) {
    return (
      <div>
        <BackLink href={resultHref}>Result</BackLink>
        <p className="mt-6 rounded-xl bg-paper p-6 text-steel">
          This scan was made before StructScan recorded its steps. Scan the crack again to see how it is measured.
        </p>
      </div>
    );
  }

  const stage = stages[index];
  const total = stages.reduce((n, s) => n + s.duration_ms, 0);

  return (
    <div>
      <BackLink href={resultHref}>Result</BackLink>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="wide text-3xl font-bold tracking-tight sm:text-4xl">How this photo was measured</h1>
          <p className="mt-1 text-steel">
            {placeName(scan.location_tag)}, {date(scan.captured_at)}. Replaying the {stages.length} steps the server ran on
            this photo, {Math.round(total)} ms of work in total.
          </p>
        </div>
        <Link href={resultHref} className="rounded-md border border-hairline bg-paper px-4 py-2 text-sm font-semibold hover:bg-slab">
          Skip to result
        </Link>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <ol className="hidden rounded-xl bg-paper p-2 shadow-[0_1px_0_var(--hairline)] lg:block" aria-label="Steps">
          {stages.map((s, i) => {
            const on = i === index;
            const done = i < index;
            return (
              <li key={s.key}>
                <button
                  onClick={() => { setPlaying(false); go(i); }}
                  aria-current={on ? "step" : undefined}
                  className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left ${on ? "bg-survey-tint" : "hover:bg-slab"}`}
                >
                  <span
                    className={`readout mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs ${
                      on ? "bg-survey text-paper" : done ? "bg-graphite text-paper" : "border border-hairline text-steel"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-sm leading-snug ${on ? "font-semibold" : ""}`}>{s.title}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-steel">
                      <span className={`size-1.5 rounded-full ${STATUS[s.status].dot}`} aria-hidden="true" />
                      {duration(s, stages)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <section className="overflow-hidden rounded-xl bg-paper shadow-[0_1px_0_var(--hairline)]" aria-live="polite">
          <div className="h-1 bg-slab">
            {playing && (
              <div
                key={`${index}-${tick}`}
                className="h-full bg-survey"
                style={{ animation: `stage-progress ${index === last ? STEP_MS + 1500 : STEP_MS}ms linear forwards` }}
              />
            )}
          </div>

          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-steel">
                Step {index + 1} of {stages.length}
              </p>
              <p className={`flex items-center gap-1.5 text-sm ${STATUS[stage.status].text}`}>
                <span className={`size-2 rounded-full ${STATUS[stage.status].dot}`} aria-hidden="true" />
                {STATUS[stage.status].label}, {duration(stage, stages)}
              </p>
            </div>
            <h2 className="wide mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{stage.title}</h2>

            <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
              <div>
                <StageVisual stage={stage} stages={stages} scan={scan} />
                {stage.key === "width" && !!stage.details?.profile && (
                  <figure className="mt-3 rounded-lg border border-hairline p-3">
                    <WidthProfileChart profile={stage.details.profile as WidthProfile} />
                    <figcaption className="mt-1 text-sm text-steel">
                      Darkness measured straight across the widest point. The width is read where the dip crosses half
                      its depth.
                    </figcaption>
                  </figure>
                )}
              </div>
              <div>
                <p className="text-[1.02rem] leading-relaxed">{stage.summary}</p>
                {stage.metrics.length > 0 && (
                  <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-hairline pt-4 text-sm">
                    {stage.metrics.map((m) => (
                      <div key={m.label}>
                        <dt className="text-steel">{m.label}</dt>
                        <dd className="font-semibold">{m.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-hairline bg-slab px-4 py-3 sm:px-6">
            <button
              onClick={() => { setPlaying(false); go(index - 1); }}
              disabled={index === 0}
              className="rounded-md border border-hairline bg-paper px-3 py-2 text-sm font-semibold hover:bg-concrete disabled:opacity-40"
            >
              Previous
            </button>
            <div className="hidden gap-1.5 sm:flex lg:hidden" aria-hidden="true">
              {stages.map((s, i) => (
                <span key={s.key} className={`h-1.5 rounded-full ${i === index ? "w-4 bg-survey" : i < index ? "w-1.5 bg-graphite" : "w-1.5 bg-hairline"}`} />
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { setPlaying((p) => !p); setTick((t) => t + 1); }}
                className="rounded-md border border-hairline bg-paper px-3 py-2 text-sm font-semibold hover:bg-concrete"
              >
                {playing ? "Pause" : "Play"}
              </button>
              {index < last ? (
                <button
                  onClick={() => { setPlaying(false); go(index + 1); }}
                  className="rounded-md bg-graphite px-4 py-2 text-sm font-semibold text-paper hover:bg-graphite/90"
                >
                  Next<span className="hidden sm:inline"> step</span>
                </button>
              ) : (
                <Link href={resultHref} className="rounded-md bg-survey px-4 py-2 text-sm font-semibold text-paper hover:bg-survey/90">
                  Result
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function StageVisual({ stage, stages, scan }: { stage: Stage; stages: Stage[]; scan: Scan }) {
  if (stage.key === "compare") return <CompareVisual stage={stage} scan={scan} />;
  if (stage.key === "risk") return <RiskVisual stage={stage} />;

  return (
    <div className="relative aspect-[3/2] overflow-hidden rounded-lg bg-graphite">
      {/* Every step's picture is stacked and cross-faded, which also preloads them all. */}
      {stages.map((s) =>
        s.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={s.key}
            src={s.image_url}
            alt={s.key === stage.key ? `${s.title}: picture from this step` : ""}
            aria-hidden={s.key !== stage.key}
            className="absolute inset-0 h-full w-full object-contain transition-opacity duration-500"
            style={{ opacity: s.key === stage.key ? 1 : 0 }}
          />
        ) : null,
      )}
    </div>
  );
}

function CompareVisual({ stage, scan }: { stage: Stage; scan: Scan }) {
  const d = stage.details as
    | { previous_overlay_url: string; previous_max_width_mm: number; max_width_mm: number; change_mm: number | null; days: number; significant: boolean }
    | null;
  if (!d) {
    return (
      <div className="grid aspect-[3/1] place-items-center rounded-lg border border-dashed border-hairline bg-slab p-6 text-center text-steel">
        First scan of this spot. The next scan will be compared with this one.
      </div>
    );
  }
  const grew = d.significant && (d.change_mm ?? 0) > 0;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Thumb url={d.previous_overlay_url} caption={`${Math.round(d.days)} days earlier`} value={`${d.previous_max_width_mm} mm`} />
      <Thumb url={scan.image.overlay_url} caption="This scan" value={`${d.max_width_mm} mm`} />
      <div className="col-span-2 rounded-lg bg-slab py-3 text-center">
        <p className={`readout text-4xl ${grew ? "text-risk-critical" : ""}`}>
          {d.change_mm == null ? "–" : `${d.change_mm > 0 ? "+" : ""}${d.change_mm.toFixed(2)}`}
          <span className="ml-1 text-base font-semibold text-steel">mm</span>
        </p>
        <p className="text-sm text-steel">{grew ? "real growth" : "within measurement noise"}</p>
      </div>
    </div>
  );
}

function Thumb({ url, caption, value }: { url: string; caption: string; value: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-hairline">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={caption} className="aspect-[3/2] w-full bg-graphite object-contain" />
      <figcaption className="flex flex-col px-3 py-2 text-sm sm:flex-row sm:justify-between sm:gap-2">
        <span className="text-steel">{caption}</span>
        <span className="font-semibold">{value}</span>
      </figcaption>
    </figure>
  );
}

function RiskVisual({ stage }: { stage: Stage }) {
  const d = stage.details as { level: RiskLevel; reasons: string[] } | null;
  if (!d) {
    return <div className="rounded-lg border border-dashed border-hairline bg-slab p-6 text-steel">No risk level for this photo.</div>;
  }
  return (
    <div className="rounded-lg border border-hairline p-5">
      <div className="flex flex-wrap items-center gap-3">
        <RiskTag level={d.level} size="lg" />
        <span className="text-lg font-semibold">{RISK_ACTION[d.level]}</span>
      </div>
      <ol className="mt-4 space-y-2">
        {d.reasons.map((r, i) => (
          <li key={r} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
            <span className="readout text-steel">{i + 1}</span>
            <span>{r}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
