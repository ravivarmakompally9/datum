import Link from "next/link";
import { TopologyMesh } from "@/components/topology-mesh";
import { RiskTag } from "@/components/ui";
import { mm } from "@/lib/format";
import sample from "@/lib/sample.json";
import { PipelineReel } from "@/components/pipeline-reel";
import { Reveal } from "@/components/reveal";
import { SampleResult } from "@/components/sample-result";
import { CameraIcon } from "@/components/site-nav";

const DEMO = "/buildings/sai-niwas-b/locations/stair-left-wall";
const MARKER = "/api/markers/aruco.png?size_mm=50&dpi=300";
const WIDEST = Math.max(...sample.scan.cracks.map((c) => c.width_max_mm ?? 0));
const RISK = sample.scan.risk?.level as Parameters<typeof RiskTag>[0]["level"];

const STEPS = [
  { title: "Stick the marker beside the crack", body: "The printed 50 mm square gives the photo its real-world scale." },
  { title: "Take one photo", body: "Hold the phone roughly flat to the wall. An angled photo is straightened automatically." },
  { title: "Read the result", body: "Width in millimetres, the change since the last scan, and whether to call an engineer." },
];

export default function Home() {
  return (
    <div>
      <section className="hero-panel -mx-2 px-5 pb-6 pt-8 sm:mx-0 sm:px-10 sm:pb-10 sm:pt-12 lg:px-12">
        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8">
          <div>
            <h1 className="rise text-[2.25rem] font-semibold leading-[1.06] tracking-[-0.035em] sm:text-[3.25rem]">
              Measure wall cracks in millimetres from one photo
            </h1>
            <p className="rise rise-2 mt-5 max-w-[30rem] text-lg leading-relaxed text-steel">
              A crack that keeps widening is one of the first signs a building is moving. Scan it once a month and
              StructScan tells you how wide it is, whether it is growing, and when to call a structural engineer.
            </p>
            <div className="rise rise-3 mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/scan" className="btn btn-primary btn-lg">
                <CameraIcon size={18} />
                Scan a crack
              </Link>
              <Link href={DEMO} className="btn btn-secondary btn-lg">
                See a crack being monitored
              </Link>
            </div>
            <p className="rise rise-4 mt-5 text-sm text-steel">
              You need the printed 50 mm marker.{" "}
              <a href={MARKER} className="font-medium text-survey hover:underline">
                Print the marker
              </a>
            </p>
          </div>
          <div className="relative flex flex-col">
            <TopologyMesh className="order-2" />
            <div className="glass order-1 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:absolute sm:left-2 sm:top-4 sm:justify-start">
              <div>
                <p className="text-xs text-steel">Sample scan, widest crack</p>
                <p className="text-lg font-semibold tracking-[-0.02em]">{mm(WIDEST)}</p>
              </div>
              <RiskTag level={RISK} />
            </div>
          </div>
        </div>
      </section>

      <section className="mt-20 sm:mt-28" aria-labelledby="pipeline">
        <Reveal>
          <h2 id="pipeline" className="wide text-[1.75rem] sm:text-[2.25rem]">What happens to your photo</h2>
          <p className="mt-2 max-w-2xl leading-relaxed text-steel">
            Every scan runs the same computer-vision steps on the server, from finding the marker to measuring the
            width at hundreds of points. This is a real scan, step by step.
          </p>
        </Reveal>
        <Reveal className="mt-6" delay={120}>
          <PipelineReel />
        </Reveal>
      </section>

      <section className="mt-20 sm:mt-28" aria-labelledby="how">
        <Reveal>
          <h2 id="how" className="wide text-[1.75rem] sm:text-[2.25rem]">How to scan</h2>
        </Reveal>
        <ol className="swipe-row -mx-4 mt-6 flex gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
          {STEPS.map((s, i) => (
            <li key={s.title} className="w-[78%] shrink-0 md:w-auto">
              <Reveal delay={i * 120} className="surface h-full p-6">
                <span className="grid size-10 place-items-center rounded-full bg-survey text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(109,61,242,0.8)]">
                  {i + 1}
                </span>
                <p className="mt-5 text-lg font-semibold tracking-[-0.01em]">{s.title}</p>
                <p className="mt-1.5 leading-relaxed text-steel">{s.body}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-20 grid items-center gap-10 sm:mt-28 lg:grid-cols-2 lg:gap-16" aria-labelledby="result">
        <Reveal>
          <h2 id="result" className="wide text-[1.75rem] sm:text-[2.25rem]">What you get back</h2>
          <p className="mt-3 max-w-md leading-relaxed text-steel">
            The widest point of each crack in millimetres, its damage category, how much it has opened since the last
            scan, and a clear next step. Every reading can be traced back through the steps above.
          </p>
          <Link href={DEMO} className="btn btn-secondary btn-md mt-6">
            Open this crack&apos;s history
          </Link>
        </Reveal>
        <Reveal delay={120}>
          <SampleResult />
        </Reveal>
      </section>

      <p className="mt-10 text-sm text-steel sm:hidden">
        StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.
      </p>
    </div>
  );
}
