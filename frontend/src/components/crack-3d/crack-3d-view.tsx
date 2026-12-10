"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { api, historyPath, type LocationHistory, type Scan } from "@/lib/api";
import { date, mm, placeName, shortDate } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { SlowNote } from "../slow-note";
import { BackLink, ErrorNote, Panel, RiskTag } from "../ui";
import { buildFrames, WIDTH_STOPS, widthColor, type Frame } from "./frames";
import type { CrackScene, ScreenPoint } from "./scene";
import { TellTale } from "./tell-tale";

const MAX_SCANS = 12;

export function Crack3DView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; tag: string }>;
  searchParams: Promise<{ scan?: string | string[] }>;
}) {
  const { id, tag } = use(params);
  const { scan: wanted } = use(searchParams);
  const building = decodeURIComponent(id);
  const location = decodeURIComponent(tag);
  const { data: history, error } = useApi<LocationHistory>(historyPath(building, location));
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!history) return;
    let alive = true;
    const points = history.points.slice(-MAX_SCANS);
    Promise.all(points.map((p) => api<Scan>(`/scans/${encodeURIComponent(p.scan_id)}`)))
      .then((scans) => scans.filter((s) => s.scale.source !== "none" && s.scale.px_per_mm))
      .then((scans) => (scans.length ? buildFrames(scans) : []))
      .then((f) => alive && setFrames(f))
      .catch((e: Error) => alive && setFailed(e.message));
    return () => {
      alive = false;
    };
  }, [history]);

  if (error) return <ErrorNote message={error.message} />;
  if (failed) return <ErrorNote message={failed} />;
  if (!history || !frames) {
    return (
      <div className="py-16" role="status">
        <div className="flex items-center gap-3 text-steel">
          <span className="size-4 animate-spin rounded-full border-2 border-hairline border-t-survey" aria-hidden="true" />
          Building the 3D wall from your scans…
        </div>
        <SlowNote className="mt-3 max-w-md" />
      </div>
    );
  }

  const back = `/buildings/${encodeURIComponent(building)}/locations/${encodeURIComponent(location)}`;
  if (!frames.length) {
    return (
      <div>
        <BackLink href={back}>Crack history</BackLink>
        <ErrorNote message="The 3D view needs a scan with the printed marker in the photo, so that the crack is in millimetres. Scan again with the marker next to the crack." />
      </div>
    );
  }
  const found = frames.findIndex((f) => f.scan.id === (Array.isArray(wanted) ? wanted[0] : wanted));
  return <Viewer frames={frames} start={found >= 0 ? found : frames.length - 1} back={back} place={placeName(location)} />;
}

function Viewer({ frames, start, back, place }: { frames: Frame[]; start: number; back: string; place: string }) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<CrackScene | null>(null);
  const [idx, setIdx] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [light, setLight] = useState(220);
  const [pin, setPin] = useState<ScreenPoint | null>(null);
  const [noGl, setNoGl] = useState(false);
  const reduced = useRef(false);

  const base = frames[frames.length - 1];
  const pinAt = base.scan.cracks[0]?.widest_point ?? null;

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let disposed = false;
    import("./scene")
      .then(({ CrackScene }) => {
        if (disposed || !box.current) return;
        try {
          scene.current = new CrackScene(box.current, frames, {
            start, pin: pinAt as [number, number] | null, focus: base.scan.cracks[0]?.bbox ?? null,
            reducedMotion: reduced.current, onPin: setPin,
          });
        } catch {
          setNoGl(true);
        }
      })
      .catch(() => setNoGl(true));
    return () => {
      disposed = true;
      scene.current?.dispose();
      scene.current = null;
    };
    // The scene is built once per set of frames.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames]);

  useEffect(() => scene.current?.show(idx, !reduced.current), [idx]);
  useEffect(() => scene.current?.setLight(light), [light]);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setIdx((i) => {
        if (i >= frames.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 1500);
    return () => clearInterval(t);
  }, [playing, frames.length]);

  const play = () => {
    if (playing) return setPlaying(false);
    if (idx >= frames.length - 1) setIdx(0);
    setPlaying(true);
  };

  const f = frames[idx];
  const width = f.tracked?.width_max_mm ?? null;
  const firstWidth = frames.find((x) => x.tracked?.width_max_mm != null)?.tracked?.width_max_mm ?? null;
  const firstDate = frames.find((x) => x.tracked)?.scan.captured_at ?? null;
  const opening = width != null && firstWidth != null ? Math.round((width - firstWidth) * 100) / 100 : null;
  const multi = frames.length > 1;

  return (
    <div>
      <BackLink href={back}>Crack history</BackLink>
      <div className="mt-2">
        <h1 className="wide text-[2rem] font-bold sm:text-[2.5rem]">{place} in 3D</h1>
        <p className="mt-1 max-w-2xl text-steel">
          The wall at true scale, built from your scans. Drag to turn it, sweep the light to see the crack&apos;s edges
          {multi ? ", then play the visits to watch it change" : ""}.
        </p>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
      <div className="relative overflow-hidden rounded-2xl bg-[#15191c]">
        <div ref={box} className="h-[clamp(300px,50vh,520px)] w-full lg:h-[clamp(480px,calc(100vh-14rem),720px)]" aria-label="3D view of the wall and crack. Drag to rotate, pinch or scroll to zoom." role="img" />
        {noGl && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-white/80">
            This device can&apos;t show 3D graphics. The crack history page has the same measurements as a chart.
          </p>
        )}
        {pin?.visible && width != null && (
          <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] whitespace-nowrap rounded-full bg-white px-3 py-1 text-sm font-semibold text-graphite shadow"
            style={{ left: pin.x, top: pin.y }}>
            <span className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ background: widthColor(width) }} />
            {mm(width)}
          </div>
        )}
        <div className="pointer-events-none absolute left-4 top-4 text-white">
          <p className="readout text-xl sm:text-2xl">{date(f.scan.captured_at)}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-white/75">
            {f.scan.risk && <span className="pointer-events-auto rounded-full bg-white/95"><RiskTag level={f.scan.risk.level} size="sm" /></span>}
            <span>{f.scan.cracks.length} {f.scan.cracks.length === 1 ? "crack" : "cracks"}</span>
            {f.newCracks > 0 && <span className="rounded-full bg-[#d7263d] px-2 py-0.5 font-semibold text-white">{f.newCracks} new</span>}
          </div>
        </div>
        <Legend />
      </div>

      <div className="grid gap-4">
        <Panel>
          {multi && (
            <div>
              <div className="flex items-center gap-3">
                <button onClick={play} className="btn btn-primary btn-md min-w-32" aria-pressed={playing}>
                  {playing ? "Pause" : idx >= frames.length - 1 ? "Replay visits" : "Play visits"}
                </button>
                <p className="text-sm text-steel">{frames.length} visits, {shortDate(frames[0].scan.captured_at)} to {shortDate(base.scan.captured_at)}</p>
              </div>
              <ol className="mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(frames.length, 4)}, minmax(0, 1fr))` }}>
                {frames.map((fr, i) => {
                  const w = fr.tracked?.width_max_mm;
                  return (
                    <li key={fr.scan.id}>
                      <button
                        onClick={() => { setPlaying(false); setIdx(i); }}
                        aria-current={i === idx}
                        className={`w-full rounded-lg border px-2 py-2 text-left transition-colors ${i === idx ? "border-graphite bg-graphite text-paper" : "border-hairline hover:bg-slab"}`}
                      >
                        <span className={`block text-xs ${i === idx ? "text-paper/70" : "text-steel"}`}>{shortDate(fr.scan.captured_at)}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 font-semibold">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: w != null ? widthColor(w) : "#9aa0a6" }} />
                          {w != null ? `${w.toFixed(2)}` : "–"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
          <label className={`block ${multi ? "mt-6" : ""}`}>
            <span className="flex justify-between text-sm">
              <span className="font-semibold">Raking light</span>
              <span className="text-steel">Torch held flat to the wall</span>
            </span>
            <input type="range" min={0} max={360} value={light} onChange={(e) => setLight(+e.target.value)}
              className="mt-3 w-full accent-[#2b55d6]" aria-label="Light direction" />
          </label>
        </Panel>

        <Panel>
          <h2 className="font-semibold">Digital tell-tale</h2>
          <p className="mt-1 text-sm text-steel">
            The gauge engineers fix across a crack and read each visit, read here from your photos.
          </p>
          <div className="mt-3">
            {multi ? (
              <TellTale openingMm={opening} since={firstDate ? date(firstDate) : null} />
            ) : (
              <p className="text-sm">Baseline set at {mm(width)}. The next scan of this spot will show how far the crack has opened.</p>
            )}
          </div>
        </Panel>
      </div>
      </div>

      <Panel className="mt-4">
        <h2 className="font-semibold">What is measured here, and what is not</h2>
        <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-3">
          <div><dt className="font-semibold">Measured</dt><dd className="mt-1 text-steel">Where the crack runs, its length and its width at each point, in mm, scaled by the 50 mm printed marker.</dd></div>
          <div><dt className="font-semibold">Colour</dt><dd className="mt-1 text-steel">The measured width along the crack. Breaks at 1 mm and 5 mm follow the BRE damage categories.</dd></div>
          <div><dt className="font-semibold">Not measured</dt><dd className="mt-1 text-steel">Depth. The groove is drawn 3 mm deep to show its shape; a single photo cannot measure how deep a crack goes.</dd></div>
        </dl>
        <p className="mt-4 text-sm">
          <Link href={`/scans/${f.scan.id}`} className="font-semibold text-survey hover:underline">Open the {shortDate(f.scan.captured_at)} scan</Link>
        </p>
      </Panel>
    </div>
  );
}

function Legend() {
  const gradient = `linear-gradient(90deg, ${WIDTH_STOPS.map(([w, c]) => `${c} ${(w / 5) * 100}%`).join(", ")})`;
  return (
    <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex flex-wrap items-end justify-between gap-2 text-xs text-white/80">
      <div className="w-44">
        <p className="mb-1 font-semibold text-white">Measured width</p>
        <div className="h-1.5 rounded-full" style={{ background: gradient }} />
        <div className="relative mt-1 h-4">
          {WIDTH_STOPS.map(([w]) => (
            <span key={w} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full" style={{ left: `${(w / 5) * 100}%` }}>
              {w === 5 ? "5+ mm" : w}
            </span>
          ))}
        </div>
      </div>
      <p className="text-right">Grid 10 mm<br />Depth is illustrative</p>
    </div>
  );
}
