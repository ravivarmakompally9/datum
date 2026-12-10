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
  const stepMs = index === last ? STEP_MS + 1500 : STEP_MS;

  const controls = (
    <div className="flex items-center gap-2">
      <button
        onClick={() => { setPlaying(false); go(index - 1); }}
        disabled={index === 0}
        className="rounded-md border border-hairline bg-paper px-3 py-2 text-sm font-semibold hover:bg-slab disabled:opacity-40"
      >
        Previous
      </button>
      <button
        onClick={() => { setPlaying((p) => !p); setTick((t) => t + 1); }}
        className="w-[4.5rem] rounded-md border border-hairline bg-paper px-3 py-2 text-sm font-semibold hover:bg-slab"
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
  );

  return (
    <div className="-mt-2 sm:-mt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="wide text-2xl font-bold tracking-tight sm:text-[1.7rem]">How this photo was measured</h1>
          <p className="text-sm text-steel">
            {placeName(scan.location_tag)}, {date(scan.captured_at)}. The {stages.length} steps the server ran on this
            photo, {Math.round(total)} ms in total.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden lg:block">{controls}</div>
          <Link href={resultHref} className="rounded-md px-3 py-2 text-sm font-semibold text-survey hover:bg-survey-tint">
            Skip to result
          </Link>
        </div>
      </div>

      <ol className="mt-4 grid grid-cols-11" aria-label="Steps">
        {stages.map((s, i) => {
          const on = i === index;
          const done = i < index;
          return (
            <li key={s.key} className="relative">
              {i > 0 && (
                <span
                  className={`absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2 ${i <= index ? "bg-graphite" : "bg-hairline"}`}
                  aria-hidden="true"
                />
              )}
              <button
                onClick={() => { setPlaying(false); go(i); }}
                aria-current={on ? "step" : undefined}
                aria-label={`Step ${i + 1}: ${s.title}`}
                className="relative flex w-full flex-col items-center gap-1 rounded-md pb-1"
              >
                <span
                  className={`readout grid size-6 place-items-center rounded-full text-xs ${
                    on
                      ? "bg-survey text-paper ring-4 ring-survey-tint"
                      : done
                        ? "bg-graphite text-paper"
                        : "border border-hairline bg-concrete text-steel"
                  }`}
                >
                  {i + 1}
                </span>
                <span className={`hidden text-center text-xs leading-tight md:block ${on ? "font-semibold text-graphite" : "text-steel"}`}>
                  {SHORT[s.key] ?? s.key}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <section className="mt-3 overflow-hidden rounded-xl bg-paper shadow-[0_1px_0_var(--hairline)]" aria-live="polite">
        <div className="h-1 bg-slab">
          {playing && (
            <div
              key={`${index}-${tick}`}
              className="h-full bg-survey"
              style={{ animation: `stage-progress ${stepMs}ms linear forwards` }}
            />
          )}
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="wide text-xl font-bold tracking-tight sm:text-2xl">
              <span className="readout mr-2 text-steel">{index + 1}</span>
              {stage.title}
            </h2>
            <p className={`flex items-center gap-1.5 text-sm ${STATUS[stage.status].text}`}>
              <span className={`size-2 rounded-full ${STATUS[stage.status].dot}`} aria-hidden="true" />
              {STATUS[stage.status].label}, {duration(stage, stages)}
            </p>
          </div>

          <div className="mt-3 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
            <StageVisual stage={stage} stages={stages} scan={scan} />
            <div>
              <p className="leading-relaxed lg:text-[0.95rem]">{stage.summary}</p>
              {stage.key === "width" && !!stage.details?.profile && (
                <figure className="mt-3 rounded-lg border border-hairline px-2 pt-2">
                  <WidthProfileChart profile={stage.details.profile as WidthProfile} />
                  <figcaption className="sr-only">
                    Darkness measured straight across the widest point. The width is read where the dip crosses half
                    its depth.
                  </figcaption>
                </figure>
              )}
              {stage.metrics.length > 0 && (
                <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 border-t border-hairline pt-3 text-sm">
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

        <div className="flex justify-end border-t border-hairline bg-slab px-4 py-3 lg:hidden">{controls}</div>
      </section>
    </div>
  );
}

const SHORT: Record<string, string> = {
  quality: "Photo check",
  marker: "Marker",
  rectify: "Straighten",
  darkness: "Darkness",
  candidates: "Candidates",
  filter: "Filter",
  length: "Centre line",
  width: "Width",
  pattern: "Pattern",
  compare: "Compare",
  risk: "Risk",
};

function StageVisual({ stage, stages, scan }: { stage: Stage; stages: Stage[]; scan: Scan }) {
  if (stage.key === "compare") return <CompareVisual stage={stage} scan={scan} />;
  if (stage.key === "risk") return <RiskVisual stage={stage} />;

  return (
    <div
      className="relative aspect-[3/2] w-full overflow-hidden rounded-lg bg-graphite"
      style={{ maxHeight: "max(240px, calc(100vh - 330px))" }}
    >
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
