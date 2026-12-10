import Link from "next/link";
import { SampleResult } from "@/components/sample-result";
import { CameraIcon } from "@/components/site-nav";

const STEPS = [
  { title: "Stick the marker beside the crack", body: "The printed 50 mm square gives the photo a real-world scale." },
  { title: "Take one photo", body: "Hold the phone roughly flat to the wall. An angled photo is straightened automatically." },
  { title: "Read the result", body: "Width in millimetres, the change since the last scan, and whether to call an engineer." },
];

// From the accuracy report on test walls with known crack widths (README, Measurement accuracy).
const PROOF = [
  { value: "90", unit: "%", label: "Of 537 real crack photos where it found the crack" },
  { value: "0.04", unit: "mm", label: "Average width error on synthetic test walls" },
  { value: "11", unit: "steps", label: "From photo to risk level, each one shown" },
];

export default function Home() {
  return (
    <div>
      <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-16">
        <div>
          <h1 className="wide text-[2.05rem] font-bold leading-[1.04] sm:text-[3.6rem]">
            Measure a wall crack in millimetres with your phone
          </h1>
          <p className="mt-4 max-w-[33rem] leading-relaxed text-steel sm:mt-6 sm:text-lg">
            A crack that keeps widening is one of the first signs a building is moving. Scan it once a month and
            StructScan tells you how wide it is, whether it is growing, and when to call a structural engineer.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:mt-8 sm:flex-row">
            <Link href="/scan" className="btn btn-primary btn-lg">
              <CameraIcon size={18} />
              Scan a crack
            </Link>
            <Link href="/buildings" className="btn btn-secondary btn-lg hidden sm:inline-flex">
              Monitored buildings
            </Link>
          </div>

          <ul className="mt-8 grid max-w-[34rem] grid-cols-3 gap-4 border-t border-hairline pt-5 sm:mt-12 sm:gap-6 sm:pt-6">
            {PROOF.map((p) => (
              <li key={p.label}>
                <span className="readout text-[1.75rem] sm:text-3xl">{p.value}</span>
                <span className="ml-1 text-sm font-semibold text-steel">{p.unit}</span>
                <span className="mt-1.5 block text-sm leading-snug text-steel">{p.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <SampleResult />
      </section>

      <section className="mt-12 sm:mt-20" aria-labelledby="how">
        <h2 id="how" className="wide text-2xl font-bold sm:text-[1.75rem]">How it works</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="surface p-6">
              <span className="readout grid size-9 place-items-center rounded-full bg-survey-tint text-base text-survey">
                {i + 1}
              </span>
              <p className="mt-5 text-lg font-semibold leading-snug">{s.title}</p>
              <p className="mt-1.5 leading-relaxed text-steel">{s.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-steel sm:hidden">
          StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.
        </p>
      </section>
    </div>
  );
}
