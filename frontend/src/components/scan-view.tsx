"use client";

import Link from "next/link";
import { use, useState } from "react";
import type { Scan } from "@/lib/api";
import { date, mm, placeName, RISK_ACTION, signedMm } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { CrackGauge } from "./crack-gauge";
import { CrackImage } from "./crack-image";
import { BackLink, ErrorNote, Loading, Panel, RiskTag } from "./ui";

export function ScanView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: scan, error, reload } = useApi<Scan>(`/scans/${encodeURIComponent(id)}`);
  const [selected, setSelected] = useState<number | null>(null);

  if (error) return <ErrorNote message={error.message} onRetry={reload} />;
  if (!scan) return <Loading label="Loading scan" />;

  const crack = scan.cracks.find((c) => c.id === (selected ?? 1)) ?? scan.cracks[0];
  const measured = scan.scale.source !== "none";
  const isWidest = crack?.id === 1;

  return (
    <div>
      <BackLink href={`/buildings/${scan.building_id}`}>Building</BackLink>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="wide text-3xl font-bold tracking-tight">{placeName(scan.location_tag)}</h1>
          <p className="text-steel">Scanned {date(scan.captured_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(scan.stages?.length ?? 0) > 0 && (
            <Link href={`/scans/${scan.id}/pipeline`} className="rounded-md border border-survey bg-survey-tint px-3 py-2 text-sm font-semibold text-survey hover:bg-survey-tint/70">
              How it was measured
            </Link>
          )}
          <Link href={`/buildings/${encodeURIComponent(scan.building_id)}/locations/${encodeURIComponent(scan.location_tag)}`} className="rounded-md border border-hairline bg-paper px-3 py-2 text-sm font-semibold hover:bg-slab">
            Crack history
          </Link>
          <Link href={`/scan?building=${encodeURIComponent(scan.building_id)}&location=${encodeURIComponent(scan.location_tag)}`} className="rounded-md bg-graphite px-3 py-2 text-sm font-semibold text-paper hover:bg-graphite/90">
            Scan again
          </Link>
        </div>
      </div>

      {scan.warnings.length > 0 && (
        <ul className="mt-5 space-y-2">
          {scan.warnings.map((w) => (
            <li key={w.code} className="rounded-lg border-l-4 border-risk-medium bg-paper px-4 py-3 text-sm">
              {w.message}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div>
          <CrackImage scan={scan} selected={crack?.id ?? null} onSelect={setSelected} />
          <p className="mt-2 text-xs text-steel">
            {measured
              ? `Corrected to face-on using the ${scan.scale.reference_size_mm} mm ${scan.scale.source === "aruco" ? "marker (dashed)" : "coin"}. Tap a crack to see its measurements.`
              : "No scale marker found, so this photo is shown as taken."}
          </p>
        </div>

        <div className="space-y-4">
          <Panel>
            {!crack ? (
              <>
                <p className="text-lg font-semibold">No cracks found</p>
                <p className="mt-1 text-steel">Nothing in this photo looks like a crack. If you can see one, move closer and scan again.</p>
              </>
            ) : (
              <>
                <p className="text-sm text-steel">{isWidest ? "Widest crack" : `Crack ${crack.id}`}, at its widest point</p>
                <p className="readout mt-1 text-6xl sm:text-7xl">
                  {crack.width_max_mm != null ? crack.width_max_mm.toFixed(2) : "–"}
                  <span className="ml-2 text-2xl font-semibold text-steel" style={{ fontVariationSettings: '"wdth" 100' }}>mm</span>
                </p>
                {crack.below_resolution && (
                  <p className="mt-2 text-sm text-risk-medium">Thinner than this photo can resolve. Move closer for an exact reading.</p>
                )}
                {measured && crack.width_max_mm != null && (
                  <div className="mt-6">
                    <CrackGauge width={crack.width_max_mm} previous={isWidest ? scan.growth?.previous_max_width_mm : null} />
                  </div>
                )}
                {!measured && (
                  <p className="mt-3 text-steel">Place the printed marker next to the crack to measure it in millimetres.</p>
                )}
                <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-hairline pt-4 text-sm">
                  <div><dt className="text-steel">Typical width</dt><dd className="font-semibold">{mm(crack.width_median_mm)}</dd></div>
                  <div><dt className="text-steel">Length</dt><dd className="font-semibold">{crack.length_mm != null ? `${crack.length_mm.toFixed(0)} mm` : "–"}</dd></div>
                  <div><dt className="text-steel">Confidence</dt><dd className="font-semibold">{Math.round(crack.confidence * 100)}%</dd></div>
                </dl>
              </>
            )}
          </Panel>

          {scan.growth && (
            <Panel>
              <p className="text-sm text-steel">Since the last scan on {date(scan.growth.previous_captured_at)}</p>
              <p className="readout mt-1 text-3xl" style={{ color: scan.growth.significant && (scan.growth.max_width_change_mm ?? 0) > 0 ? "var(--risk-critical)" : undefined }}>
                {signedMm(scan.growth.max_width_change_mm)}
              </p>
              <p className="mt-1 text-sm">
                {scan.growth.rate_mm_per_30d == null
                  ? `Only ${scan.growth.days_since_previous} days apart. Scan again after a week to judge growth.`
                  : scan.growth.significant
                    ? `${scan.growth.days_since_previous} days apart: ${Math.abs(scan.growth.rate_mm_per_30d).toFixed(2)} mm a month.`
                    : `Within measurement noise (±${scan.growth.noise_floor_mm.toFixed(2)} mm). Treated as stable.`}
              </p>
            </Panel>
          )}

          {scan.risk && (
            <Panel>
              <div className="flex flex-wrap items-center gap-3">
                <RiskTag level={scan.risk.level} size="lg" />
                <span className="font-semibold">{RISK_ACTION[scan.risk.level]}</span>
              </div>
              <ul className="mt-4 space-y-1.5 text-sm">
                {scan.risk.reasons.map((r) => (
                  <li key={r} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-graphite" />{r}</li>
                ))}
              </ul>
              <p className="mt-4 border-t border-hairline pt-3 text-xs text-steel">{scan.risk.disclaimer}</p>
            </Panel>
          )}
        </div>
      </div>

      {scan.cracks.length > 1 && (
        <Panel className="mt-6 overflow-x-auto">
          <h2 className="font-semibold">All cracks in this photo</h2>
          <table className="mt-3 w-full min-w-[520px] text-sm">
            <thead className="text-left text-steel">
              <tr><th className="py-2 font-normal">Crack</th><th className="font-normal">Widest</th><th className="font-normal">Typical</th><th className="font-normal">Length</th><th className="font-normal">Damage category</th><th className="font-normal">Confidence</th></tr>
            </thead>
            <tbody>
              {scan.cracks.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelected(c.id)}
                  className={`cursor-pointer border-t border-hairline ${c.id === crack?.id ? "bg-survey-tint" : "hover:bg-slab"}`}
                >
                  <td className="py-2 font-semibold">{c.id}</td>
                  <td>{c.width_max_mm != null ? mm(c.width_max_mm) : `${c.width_max_px} px`}</td>
                  <td>{mm(c.width_median_mm)}</td>
                  <td>{c.length_mm != null ? `${c.length_mm.toFixed(0)} mm` : `${c.length_px.toFixed(0)} px`}</td>
                  <td>{c.category_label ?? "–"}</td>
                  <td>{Math.round(c.confidence * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      <p className="mt-6 text-xs text-steel">
        {measured
          ? `Scale ${scan.scale.px_per_mm} px per mm${scan.scale.perspective_corrected ? ", perspective corrected" : ""}. Smallest measurable width about ${mm(scan.scale.resolution_limit_mm)}. Measured in ${scan.processing_ms} ms.`
          : `Measured in ${scan.processing_ms} ms.`}
      </p>
    </div>
  );
}
