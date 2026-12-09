import { CATEGORIES, gaugePosition } from "@/lib/format";

/**
 * A crack gauge: the measured width placed on the damage scale.
 * Each category gets an equal share of the bar so hairline and severe cracks
 * are both readable. The previous scan, if any, is a hollow marker.
 */
export function CrackGauge({ width, previous }: { width: number; previous?: number | null }) {
  const pos = gaugePosition(width);
  const prevPos = previous != null ? gaugePosition(previous) : null;
  const n = CATEGORIES.length;
  const active = CATEGORIES.findIndex((c) => width <= c.upTo);

  return (
    <figure className="select-none" aria-label={`Width ${width.toFixed(2)} mm on the crack damage scale`}>
      <div className="relative h-14">
        {/* scale segments */}
        <div className="absolute inset-x-0 bottom-3 flex h-5 overflow-hidden rounded-sm">
          {CATEGORIES.map((c, i) => (
            <div
              key={c.label}
              className="relative h-full flex-1 border-r border-paper last:border-r-0"
              style={{ background: i === active ? "var(--survey-tint)" : `color-mix(in srgb, var(--graphite) ${6 + i * 5}%, var(--slab))` }}
            >
              {/* minor ticks */}
              {[0.25, 0.5, 0.75].map((t) => (
                <span key={t} className="absolute bottom-0 h-1.5 w-px bg-graphite/25" style={{ left: `${t * 100}%` }} />
              ))}
            </div>
          ))}
        </div>
        {/* boundary labels */}
        {CATEGORIES.slice(0, -1).map((c, i) => (
          <span
            key={c.upTo}
            className="absolute bottom-0 -translate-x-1/2 text-[10px] leading-none text-steel"
            style={{ left: `${((i + 1) / n) * 100}%` }}
          >
            {c.upTo}
          </span>
        ))}
        {/* growth span */}
        {prevPos != null && prevPos < pos && (
          <span
            className="absolute bottom-[1.375rem] h-0.5 bg-survey/60"
            style={{ left: `${prevPos * 100}%`, width: `${(pos - prevPos) * 100}%` }}
          />
        )}
        {prevPos != null && (
          <span
            className="absolute bottom-[1.05rem] size-3 -translate-x-1/2 rounded-full border-2 border-survey bg-paper"
            style={{ left: `${prevPos * 100}%` }}
            title={`Previous scan ${previous!.toFixed(2)} mm`}
          />
        )}
        {/* needle */}
        <span className="absolute bottom-2 top-0 w-0.5 -translate-x-1/2 bg-survey" style={{ left: `${pos * 100}%` }} />
        <span className="absolute top-0 size-2.5 -translate-x-1/2 rotate-45 bg-survey" style={{ left: `${pos * 100}%` }} />
      </div>
      <figcaption className="mt-2 flex text-[11px] text-steel">
        {CATEGORIES.map((c, i) => (
          <span key={c.label} className={`flex-1 text-center leading-tight ${i === active ? "font-semibold text-graphite" : ""}`}>
            {/* On narrow screens only the active category is named; the rest stay as tick spaces. */}
            <span className={i === active ? "whitespace-nowrap" : "invisible sm:visible"}>{c.label}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
