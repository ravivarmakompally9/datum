import Link from "next/link";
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
      <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <h1 className="text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[3.25rem]">
            Measure wall cracks in millimetres from one photo
          </h1>
          <p className="mt-5 max-w-[32rem] text-lg leading-relaxed text-steel">
            A crack that keeps widening is one of the first signs a building is moving. Scan it once a month and
            StructScan tells you how wide it is, whether it is growing, and when to call a structural engineer.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/scan" className="btn btn-primary btn-lg">
              <CameraIcon size={18} />
              Scan a crack
            </Link>
            <Link href={DEMO} className="btn btn-secondary btn-lg">
              See a crack being monitored
            </Link>
          </div>
          <p className="mt-5 text-sm text-steel">
            You need the printed 50 mm marker.{" "}
            <a href={MARKER} className="font-medium text-survey hover:underline">
              Print the marker
            </a>
          </p>
        </div>
        <SampleResult />
      </section>

      <section className="mt-20 sm:mt-28" aria-labelledby="pipeline">
        <h2 id="pipeline" className="wide text-[1.75rem] sm:text-[2rem]">What happens to your photo</h2>
        <p className="mt-2 max-w-2xl leading-relaxed text-steel">
          Every scan runs the same computer-vision steps on the server, from finding the marker to measuring the
          width at hundreds of points. This is a real scan, step by step.
        </p>
        <div className="mt-6">
          <PipelineReel />
        </div>
      </section>

      <section className="mt-20 sm:mt-28" aria-labelledby="how">
        <h2 id="how" className="wide text-[1.75rem] sm:text-[2rem]">How to scan</h2>
        <ol className="mt-6 grid gap-8 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="border-t border-hairline pt-5">
              <span className="text-sm font-medium text-steel">Step {i + 1}</span>
              <p className="mt-2 text-lg font-semibold tracking-[-0.01em]">{s.title}</p>
              <p className="mt-1.5 leading-relaxed text-steel">{s.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 text-sm text-steel sm:hidden">
          StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.
        </p>
      </section>
    </div>
  );
}
