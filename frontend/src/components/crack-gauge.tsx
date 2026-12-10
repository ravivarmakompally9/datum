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
      <div className="relative h-12">
        {/* scale segments, filled up to the crack's category */}
        <div className="absolute inset-x-0 bottom-4 flex h-2.5 gap-1">
          {CATEGORIES.map((c, i) => (
            <div
              key={c.label}
              className="h-full flex-1 rounded-full"
              style={{ background: i === active ? "var(--graphite)" : i < active ? "#c5cbd5" : "var(--slab)" }}
            />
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
        {/* growth span and previous scan */}
        {prevPos != null && prevPos < pos && (
          <span
            className="absolute bottom-[1.05rem] h-[3px] rounded-full bg-survey/50"
            style={{ left: `${prevPos * 100}%`, width: `${(pos - prevPos) * 100}%` }}
          />
        )}
        {prevPos != null && (
          <span
            className="absolute bottom-[0.85rem] size-3.5 -translate-x-1/2 rounded-full border-2 border-survey bg-paper"
            style={{ left: `${prevPos * 100}%` }}
            title={`Previous scan ${previous!.toFixed(2)} mm`}
          />
        )}
        {/* needle */}
        <span className="absolute bottom-[0.65rem] top-1 w-[3px] -translate-x-1/2 rounded-full bg-graphite" style={{ left: `${pos * 100}%` }} />
        <span className="absolute top-0 size-3 -translate-x-1/2 rounded-full border-[3px] border-graphite bg-paper" style={{ left: `${pos * 100}%` }} />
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

