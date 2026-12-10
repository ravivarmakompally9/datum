"use client";

import Link from "next/link";
import { use } from "react";
import { historyPath, type LocationHistory } from "@/lib/api";
import { date, mm, placeName, signedMm } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { HistoryChart } from "./history-chart";
import { BackLink, ErrorNote, Loading, Panel, RiskTag } from "./ui";

export function HistoryView({ params }: { params: Promise<{ id: string; tag: string }> }) {
  const { id, tag } = use(params);
  const building = decodeURIComponent(id);
  const location = decodeURIComponent(tag);
  const { data: h, error, reload } = useApi<LocationHistory>(historyPath(building, location));

  if (error) return <ErrorNote message={error.message} onRetry={reload} />;
  if (!h) return <Loading label="Loading crack history" />;

  const t = h.trend;
  const latest = h.points[h.points.length - 1];
  const headline =
    t.status === "growing" ? `Widening ${t.rate_mm_per_30d?.toFixed(2)} mm a month`
    : t.status === "stable" ? "Stable"
    : "One scan so far";

  return (
    <div>
      <BackLink href={`/buildings/${encodeURIComponent(building)}`}>Building</BackLink>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="wide text-[2rem] font-bold sm:text-[2.5rem]">{placeName(h.location_tag)}</h1>
          <p className="text-steel">{h.points.length} scans over {Math.round(t.days_covered)} days</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Link
            href={`/buildings/${encodeURIComponent(building)}/locations/${encodeURIComponent(h.location_tag)}/3d`}
            className="btn btn-md bg-graphite text-paper hover:bg-[#2a3035]"
          >
            {h.points.length > 1 ? "Replay in 3D" : "View in 3D"}
          </Link>
          <Link
            href={`/scan?building=${encodeURIComponent(building)}&location=${encodeURIComponent(h.location_tag)}`}
            className="btn btn-primary btn-md"
          >
            Scan again
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <Panel>
          <h2 className="font-semibold">Widest crack width</h2>
          <div className="mt-3"><HistoryChart points={h.points} /></div>
        </Panel>
        <Panel>
          <p className="text-sm text-steel">Trend</p>
          <p className={`readout mt-1 text-3xl ${t.status === "growing" ? "text-risk-critical" : ""}`}>{headline}</p>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-steel">First scan</dt><dd className="font-semibold">{mm(t.first_max_width_mm)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-steel">Latest scan</dt><dd className="font-semibold">{mm(t.latest_max_width_mm)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-steel">Change</dt><dd className="font-semibold">{signedMm(t.change_mm)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-steel">Current risk</dt><dd><RiskTag level={latest?.risk_level} size="sm" /></dd></div>
          </dl>
          {t.status === "growing" && (
            <p className="mt-5 border-t border-hairline pt-4 text-sm">
              A crack that keeps widening is a sign of active movement. Share this history with a structural engineer.
            </p>
          )}
        </Panel>
      </div>

      <h2 className="mt-8 text-lg font-semibold">Scans</h2>
      <ol className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {[...h.points].reverse().map((p) => (
          <li key={p.scan_id}>
            <Link href={`/scans/${p.scan_id}`} className="block overflow-hidden surface !rounded-2xl hover:ring-2 hover:ring-survey">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.overlay_url} alt={`Scan from ${date(p.captured_at)}`} className="aspect-[3/2] w-full bg-graphite object-cover" loading="lazy" />
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>{date(p.captured_at)}</span>
                <span className="font-semibold">{mm(p.max_width_mm)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
