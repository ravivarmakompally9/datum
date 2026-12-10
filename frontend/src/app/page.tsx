import Link from "next/link";
import { Hero3D } from "@/components/hero-3d/hero-3d";
import { PipelineReel } from "@/components/pipeline-reel";
import { SampleResult } from "@/components/sample-result";
import { CameraIcon } from "@/components/site-nav";

const DEMO = "/buildings/sai-niwas-b/locations/stair-left-wall";
const MARKER = "/api/markers/aruco.png?size_mm=50&dpi=300";

const STEPS = [
  { title: "Stick the marker beside the crack", body: "The printed 50 mm square gives the photo its real-world scale." },
  { title: "Take one photo", body: "Hold the phone roughly flat to the wall. An angled photo is straightened automatically." },
  { title: "Read the result", body: "Width in millimetres, the change since the last scan, and whether to call an engineer." },
];

export default function Home() {
  return (
    <div>
      <section className="grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
        <div>
          <h1 className="rise text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[3.25rem]">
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
        <Hero3D />
      </section>

      <section className="reveal mt-20 sm:mt-28" aria-labelledby="pipeline">
        <h2 id="pipeline" className="wide text-[1.75rem] sm:text-[2rem]">What happens to your photo</h2>
        <p className="mt-2 max-w-2xl leading-relaxed text-steel">
          Every scan runs the same computer-vision steps on the server, from finding the marker to measuring the
          width at hundreds of points. This is a real scan, step by step.
        </p>
        <div className="mt-6">
          <PipelineReel />
        </div>
      </section>

      <section className="reveal mt-20 grid items-start gap-10 sm:mt-28 lg:grid-cols-2 lg:gap-16" aria-labelledby="how">
        <div>
          <h2 id="how" className="wide text-[1.75rem] sm:text-[2rem]">How to scan</h2>
          <ol className="mt-6 grid gap-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-survey-tint text-sm font-semibold text-survey">
                  {i + 1}
                </span>
                <div>
                  <p className="text-lg font-semibold tracking-[-0.01em]">{s.title}</p>
                  <p className="mt-1 leading-relaxed text-steel">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <SampleResult />
      </section>

      <p className="mt-10 text-sm text-steel sm:hidden">
        StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.
      </p>
    </div>
  );
}
