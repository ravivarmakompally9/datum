import Link from "next/link";
import { SampleResult } from "@/components/sample-result";

const STEPS = [
  { title: "Stick the marker beside the crack", body: "The printed 50 mm square gives the photo a real-world scale." },
  { title: "Take a photo", body: "Hold the phone flat to the wall. A slightly angled photo is straightened automatically." },
  { title: "Read the result", body: "Width in millimetres, the change since the last scan, and whether to call an engineer." },
];

export default function Home() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:grid-rows-[auto_1fr] lg:gap-x-14 lg:gap-y-12 lg:pt-4">
      <div className="lg:col-start-1 lg:row-start-1">
        <h1 className="wide text-[2.15rem] font-bold leading-[1.05] tracking-tight sm:text-5xl">
          Measure a wall crack in millimetres with your phone
        </h1>
        <p className="mt-5 max-w-[34rem] text-lg text-steel">
          A crack that keeps widening is one of the first signs a building is moving. Scan it once a month and StructScan
          tells you how wide it is, whether it is growing, and when to call a structural engineer.
        </p>
        <div className="mt-7 grid grid-cols-2 gap-3 sm:flex">
          <Link href="/scan" className="rounded-lg bg-survey px-4 py-3.5 text-center font-semibold text-paper hover:bg-survey/90 sm:px-6 sm:text-lg">
            Scan a crack
          </Link>
          <Link href="/buildings" className="rounded-lg border border-hairline bg-paper px-4 py-3.5 text-center font-semibold hover:bg-slab sm:px-6 sm:text-lg">
            Monitored buildings
          </Link>
        </div>
      </div>

      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <SampleResult />
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        <h2 className="text-lg font-semibold">How it works</h2>
        <ol className="mt-4 space-y-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
              <span className="readout grid size-9 place-items-center rounded-full bg-graphite text-base text-paper">{i + 1}</span>
              <div>
                <p className="font-semibold">{s.title}</p>
                <p className="text-steel">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-steel">
          StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.
        </p>
      </div>
    </div>
  );
}
