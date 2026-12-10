"use client";

import { useEffect, useRef, useState } from "react";
import type { Scan } from "@/lib/api";
import sample from "@/lib/sample.json";
import { RiskTag } from "@/components/ui";
import { mm } from "@/lib/format";
import type { HeroInput, Pin, PinName } from "./hero-scene";

const scan = sample.scan as unknown as Scan;
const widest = [...scan.cracks].sort((a, b) => (b.width_max_mm ?? 0) - (a.width_max_mm ?? 0))[0];

const INPUT: HeroInput = {
  imageUrl: scan.image.rectified_url!,
  width: scan.image.width,
  height: scan.image.height,
  pxPerMm: scan.scale.px_per_mm ?? 8,
  marker: (scan.scale as unknown as { reference_polygon: number[][] }).reference_polygon,
  cracks: [widest, ...scan.cracks.filter((c) => c !== widest)].map((c) => ({
    polygon: c.polygon,
    widest: c.widest_point as [number, number],
  })),
};

function place(el: HTMLElement | null, p: Pin) {
  if (!el) return;
  el.style.left = `${p.x}%`;
  el.style.top = `${p.y}%`;
  el.dataset.shown = p.shown ? "1" : "0";
}

/** The sample wall in 3D, scanned by a sweeping beam. Falls back to the flat photo without WebGL. */
export function Hero3D() {
  const box = useRef<HTMLDivElement>(null);
  const crackPin = useRef<HTMLDivElement>(null);
  const markerPin = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let scene: { dispose(): void } | null = null;
    let cancelled = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("./hero-scene")
      .then(({ HeroScene }) => {
        if (cancelled) return;
        scene = new HeroScene(el, INPUT, {
          reducedMotion,
          onFrame: (pins: Record<PinName, Pin>, progress: number) => {
            place(crackPin.current, pins.crack);
            place(markerPin.current, pins.marker);
            if (readout.current) readout.current.dataset.shown = pins.crack.shown ? "1" : "0";
            if (bar.current) bar.current.style.transform = `scaleX(${progress})`;
          },
        });
        setReady(true);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      scene?.dispose();
    };
  }, []);

  if (failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={INPUT.imageUrl} alt="Sample wall with a printed marker and two cracks" className="w-full rounded-2xl" />
    );
  }

  return (
    <div className="hero-stage relative lg:-mr-4">
      <div
        ref={box}
        className={`relative aspect-[16/10] w-full transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
        role="img"
        aria-label={`A real scan in 3D: the printed marker is found first, then the widest crack is measured at ${mm(widest.width_max_mm)}.`}
      >
        <div ref={markerPin} data-shown="0" className="hero-pin pointer-events-none absolute hidden sm:block -translate-x-1/2 -translate-y-full">
          <span className="rounded-full border border-hairline bg-white/95 px-2.5 py-1 text-xs font-medium text-graphite shadow-sm">
            50 mm marker found
          </span>
        </div>
        <div ref={crackPin} data-shown="0" className="hero-pin pointer-events-none absolute -translate-x-1/2 -translate-y-full">
          <span className="rounded-full bg-survey px-3 py-1.5 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(49,73,255,0.8)]">
            {mm(widest.width_max_mm)}
          </span>
        </div>
        <div className="absolute inset-x-6 bottom-0 h-0.5 overflow-hidden rounded-full bg-survey/10 sm:inset-x-10" aria-hidden="true">
          <div ref={bar} className="h-full origin-left scale-x-0 bg-survey" />
        </div>
      </div>

      <div
        ref={readout}
        data-shown="0"
        className="hero-pin mt-3 inline-flex items-center gap-3 rounded-xl sm:absolute sm:bottom-5 sm:left-5 sm:mt-0 border border-hairline bg-white/95 px-3.5 py-2.5 shadow-[0_12px_30px_-16px_rgba(15,20,28,0.35)] backdrop-blur"
      >
        <div>
          <p className="text-xs text-steel">Widest crack</p>
          <p className="text-lg font-semibold tracking-[-0.02em]">{mm(widest.width_max_mm)}</p>
        </div>
        <RiskTag level={scan.risk?.level} />
      </div>

    </div>
  );
}
