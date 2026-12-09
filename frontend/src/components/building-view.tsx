"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { api, historyPath, type Building, type LocationHistory } from "@/lib/api";
import { date, mm, placeName, riskRank, RISK_ACTION, trendText } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Sparkline } from "./sparkline";
import { BackLink, ErrorNote, Loading, RiskTag } from "./ui";

export function BuildingView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: b, error, reload } = useApi<Building>(`/buildings/${encodeURIComponent(id)}`);
  const [hist, setHist] = useState<Record<string, LocationHistory>>({});

  useEffect(() => {
    if (!b) return;
    Promise.all(b.locations.map((l) => api<LocationHistory>(historyPath(b.id, l.location_tag)).catch(() => null)))
      .then((hs) => setHist(Object.fromEntries(hs.filter((h): h is LocationHistory => !!h).map((h) => [h.location_tag, h]))));
  }, [b]);

  if (error) return <ErrorNote message={error.message} onRetry={reload} />;
  if (!b) return <Loading label="Loading building" />;

  const age = b.year_built ? new Date().getFullYear() - b.year_built : null;
  const locations = [...b.locations].sort(
    (x, y) => riskRank(x.latest_risk_level) - riskRank(y.latest_risk_level) || (y.latest_max_width_mm ?? 0) - (x.latest_max_width_mm ?? 0),
  );

  return (
    <div>
      <BackLink href="/buildings">All buildings</BackLink>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="wide text-3xl font-bold tracking-tight sm:text-4xl">{b.name}</h1>
          <p className="mt-1 text-steel">
            {[b.address, b.ward, b.year_built ? `built ${b.year_built} (${age} years)` : null].filter(Boolean).join(", ")}
          </p>
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <RiskTag level={b.risk_level} size="lg" />
          {b.risk_level && <span className="text-sm text-steel">{RISK_ACTION[b.risk_level]}</span>}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Monitored cracks ({locations.length})</h2>
        <Link href={`/scan?building=${encodeURIComponent(b.id)}`} className="rounded-md bg-graphite px-4 py-2 text-sm font-semibold text-paper hover:bg-graphite/90">
          Scan a crack here
        </Link>
      </div>

      {locations.length === 0 ? (
        <p className="mt-4 rounded-xl bg-paper p-6 text-steel">No scans yet. Scan a crack to start tracking it.</p>
      ) : (
        <ul className="mt-4 divide-y divide-hairline overflow-hidden rounded-xl bg-paper shadow-[0_1px_0_var(--hairline)]">
          {locations.map((l) => {
            const h = hist[l.location_tag];
            const series = h?.points.map((p) => p.max_width_mm).filter((v): v is number => v != null) ?? [];
            return (
              <li key={l.location_tag}>
                <Link
                  href={`/buildings/${encodeURIComponent(b.id)}/locations/${encodeURIComponent(l.location_tag)}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-4 hover:bg-slab sm:grid-cols-[minmax(0,1.4fr)_120px_minmax(0,1fr)_auto]"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{placeName(l.location_tag)}</p>
                    <p className="text-sm text-steel">{l.scan_count} {l.scan_count === 1 ? "scan" : "scans"}, last {date(l.latest_captured_at)}</p>
                  </div>
                  <div className="hidden sm:block"><Sparkline values={series} width={110} height={32} /></div>
                  <div className="hidden sm:block">
                    <p className="readout text-2xl">{l.latest_max_width_mm != null ? l.latest_max_width_mm.toFixed(2) : "–"}<span className="ml-1 text-sm font-normal text-steel">mm</span></p>
                    <p className={`text-sm ${l.trend_status === "growing" ? "font-semibold text-risk-critical" : "text-steel"}`}>
                      {trendText(l.trend_status, h?.trend.rate_mm_per_30d)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <RiskTag level={l.latest_risk_level} size="sm" />
                    <span className="text-sm sm:hidden">{mm(l.latest_max_width_mm)}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
