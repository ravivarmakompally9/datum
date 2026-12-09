"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, historyPath, type Building, type LocationHistory, type LocationSummary } from "@/lib/api";
import { mm, placeName, riskRank, RISK_ACTION, trendText } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Sparkline } from "./sparkline";
import { ErrorNote, Loading, RiskTag } from "./ui";

const BuildingsMap = dynamic(() => import("./buildings-map"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-slab" />,
});

type Histories = Record<string, LocationHistory>;
const key = (b: string, t: string) => `${b}/${t}`;

export function BuildingQueue() {
  const { data, error, reload } = useApi<Building[]>("/buildings");
  const [histories, setHistories] = useState<Histories>({});

  useEffect(() => {
    if (!data) return;
    const jobs = data.flatMap((b) => b.locations.map((l) => [b.id, l.location_tag] as const));
    Promise.all(jobs.map(([b, t]) => api<LocationHistory>(historyPath(b, t)).then((h) => [key(b, t), h] as const).catch(() => null)))
      .then((pairs) => setHistories(Object.fromEntries(pairs.filter((p) => p !== null))));
  }, [data]);

  const ranked = useMemo(
    () => [...(data ?? [])].sort((a, b) => riskRank(a.risk_level) - riskRank(b.risk_level) || b.scan_count - a.scan_count),
    [data],
  );

  if (error) return <ErrorNote message={error.message} onRetry={reload} />;
  if (!data) return <Loading label="Loading buildings" />;

  const urgent = ranked.filter((b) => b.risk_level === "critical" || b.risk_level === "high").length;
  const widening = ranked.reduce((n, b) => n + b.locations.filter((l) => l.trend_status === "growing").length, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-start">
      <div>
        <h1 className="wide text-3xl font-bold tracking-tight sm:text-4xl">Who needs an engineer first</h1>
        <p className="mt-2 max-w-prose text-steel">
          {urgent > 0
            ? `${urgent} of ${ranked.length} buildings need a structural engineer. ${widening} ${widening === 1 ? "crack is" : "cracks are"} widening.`
            : `${ranked.length} buildings monitored. No building needs an engineer right now.`}
        </p>

        {ranked.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-hairline bg-paper p-8 text-center">
            <p className="font-semibold">No buildings yet</p>
            <p className="mt-1 text-steel">Scan your first crack to start monitoring a building.</p>
            <Link href="/scan" className="mt-4 inline-block rounded-md bg-graphite px-4 py-2 font-semibold text-paper">Scan a crack</Link>
          </div>
        ) : (
          <ol className="mt-6 divide-y divide-hairline overflow-hidden rounded-xl bg-paper shadow-[0_1px_0_var(--hairline)]">
            {ranked.map((b, i) => (
              <QueueRow key={b.id} rank={i + 1} building={b} histories={histories} />
            ))}
          </ol>
        )}
      </div>

      <aside className="lg:sticky lg:top-6">
        <div className="h-72 overflow-hidden rounded-xl bg-paper shadow-[0_1px_0_var(--hairline)] lg:h-[460px]">
          <BuildingsMap buildings={ranked} />
        </div>
        <p className="mt-2 text-xs text-steel">Tap a building on the map to open it. Larger dots need an engineer now.</p>
      </aside>
    </div>
  );
}

function worstLocation(b: Building): LocationSummary | undefined {
  return [...b.locations].sort(
    (x, y) =>
      riskRank(x.latest_risk_level) - riskRank(y.latest_risk_level) ||
      Number(y.trend_status === "growing") - Number(x.trend_status === "growing") ||
      (y.latest_max_width_mm ?? 0) - (x.latest_max_width_mm ?? 0),
  )[0];
}

function QueueRow({ rank, building: b, histories }: { rank: number; building: Building; histories: Histories }) {
  const loc = worstLocation(b);
  const hist = loc ? histories[key(b.id, loc.location_tag)] : undefined;
  const series = hist?.points.map((p) => p.max_width_mm).filter((v): v is number => v != null) ?? [];
  const age = b.year_built ? new Date().getFullYear() - b.year_built : null;

  return (
    <li>
      <Link href={`/buildings/${b.id}`} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 px-4 py-4 hover:bg-slab sm:grid-cols-[2.5rem_minmax(0,1fr)_11rem] sm:px-5">
        <span className="readout pt-0.5 text-2xl text-steel/60">{rank}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="truncate text-lg font-semibold">{b.name}</span>
            <span className="sm:hidden"><RiskTag level={b.risk_level} size="sm" /></span>
          </div>
          <p className="text-sm text-steel">
            {[b.address, b.ward, age ? `${age} years old` : null].filter(Boolean).join(", ")}
          </p>
          {loc && (
            <div className="mt-3 flex items-center justify-between gap-4 rounded-lg bg-slab px-3 py-2.5">
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{placeName(loc.location_tag)}</p>
                <p>
                  <span className="text-steel">
                    {loc.latest_max_width_mm != null ? `${mm(loc.latest_max_width_mm)} wide` : "Not measured"},{" "}
                  </span>
                  <span className={loc.trend_status === "growing" ? "font-semibold text-risk-critical" : "text-steel"}>
                    {trendText(loc.trend_status, hist?.trend.rate_mm_per_30d).toLowerCase()}
                  </span>
                </p>
              </div>
              <div className="shrink-0">
                <div className="sm:hidden"><Sparkline values={series} width={64} height={28} /></div>
                <div className="hidden sm:block"><Sparkline values={series} width={104} height={34} /></div>
              </div>
            </div>
          )}
        </div>
        <div className="hidden flex-col items-end gap-1 sm:flex">
          <RiskTag level={b.risk_level} />
          {b.risk_level && <span className="text-xs text-steel">{RISK_ACTION[b.risk_level]}</span>}
        </div>
      </Link>
    </li>
  );
}
