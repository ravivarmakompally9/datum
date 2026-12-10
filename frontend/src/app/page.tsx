import Link from "next/link";
import { TopologyMesh } from "@/components/topology-mesh";
import { RiskTag } from "@/components/ui";
import { mm } from "@/lib/format";
import sample from "@/lib/sample.json";
import { CameraIcon } from "@/components/site-nav";

const DEMO = "/buildings/sai-niwas-b/locations/stair-left-wall";
const MARKER = "/api/markers/aruco.png?size_mm=50&dpi=300";
const WIDEST = Math.max(...sample.scan.cracks.map((c) => c.width_max_mm ?? 0));
const RISK = sample.scan.risk?.level as Parameters<typeof RiskTag>[0]["level"];

const SUPPORTING = [
  { src: "/sample/stages/marker.jpg", alt: "The printed marker outlined in green beside two cracks", caption: "The printed marker sets the scale" },
  { src: "/sample/stages/length.jpg", alt: "Each crack traced along its centre line, both 60 mm long", caption: "Each crack is traced along its centre line" },
];

// Two full-screen pages: the mesh hero, then one real scan in pictures.
export default function Home() {
  return (
    <div className="home-pages">
      <section className="hero-panel home-page flex">
        <TopologyMesh fill className="absolute inset-0" />
        <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-6xl flex-col px-5 pt-10 sm:px-6 sm:pt-16 md:justify-center md:pb-16 md:pt-0">
          <div className="pointer-events-auto max-w-[34rem] md:max-w-[25rem] lg:max-w-[34rem]">
            <h1 className="rise text-[2.1rem] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[3.5rem] md:text-[2.75rem] lg:text-[3.5rem]">
              Measure wall cracks in millimetres from one photo
            </h1>
            <p className="rise rise-2 mt-4 text-lg leading-relaxed text-steel sm:mt-5">
              Scan a crack once a month and see whether it is growing<span className="hidden sm:inline">, and when to call a structural engineer</span>.
            </p>
            <div className="rise rise-3 mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row md:flex-col lg:flex-row">
              <Link href="/scan" className="btn btn-primary btn-lg">
                <CameraIcon size={18} />
                Scan a crack
              </Link>
              <Link href={DEMO} className="btn btn-secondary btn-lg hidden sm:inline-flex">
                See a crack being monitored
              </Link>
            </div>
            <p className="rise rise-4 mt-4 text-sm text-steel sm:mt-5">
              You need the printed 50 mm marker.{" "}
              <a href={MARKER} className="font-medium text-survey hover:underline">
                Print the marker
              </a>
            </p>
          </div>
        </div>
      </section>

      <section className="home-page flex items-center" aria-labelledby="scan-pictures">
        <div className="mx-auto w-full max-w-5xl px-5 pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="scan-pictures" className="text-[1.75rem] font-semibold tracking-[-0.03em] sm:text-[2.25rem]">
                One photo, measured
              </h2>
              <p className="mt-2 hidden max-w-xl leading-relaxed text-steel sm:block">
                A real scan from the app. The width is measured across every point of each crack.
              </p>
            </div>
            <Link href={DEMO} className="btn btn-secondary btn-md">
              See this crack&apos;s history
            </Link>
          </div>

          <figure className="mt-5 sm:mt-8">
            <div className="relative overflow-hidden rounded-[22px] border border-hairline bg-[#5c5c5c] shadow-[0_30px_60px_-40px_rgba(76,40,170,0.6)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/sample/stages/width.jpg"
                alt="Two cracks coloured by width; the widest point of crack 1 reads 3.67 mm"
                className="aspect-[3/1] w-full object-cover"
              />
              <div className="glass absolute bottom-3 right-3 hidden items-center gap-3 rounded-2xl px-4 py-2.5 sm:flex">
                <div>
                  <p className="text-xs text-steel">Widest crack</p>
                  <p className="text-lg font-semibold tracking-[-0.02em]">{mm(WIDEST)}</p>
                </div>
                <RiskTag level={RISK} />
              </div>
            </div>
            <figcaption className="mt-2.5 flex items-center justify-between gap-3 text-sm text-steel">
              <span className="hidden sm:inline">Width measured at every point</span>
              <span className="whitespace-nowrap sm:hidden">
                Widest crack <span className="font-semibold text-graphite">{mm(WIDEST)}</span>
              </span>
              <span className="sm:hidden">
                <RiskTag level={RISK} />
              </span>
            </figcaption>
          </figure>

          <div className="mt-4 grid gap-4 sm:mt-5 sm:grid-cols-2 sm:gap-5">
            {SUPPORTING.map((p) => (
              <figure key={p.src}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.src}
                  alt={p.alt}
                  className="aspect-[3/1] w-full rounded-[18px] border border-hairline bg-[#5c5c5c] object-cover"
                />
                <figcaption className="mt-2 text-sm text-steel">{p.caption}</figcaption>
              </figure>
            ))}
          </div>

          <p className="mt-4 text-xs leading-relaxed text-steel sm:hidden">
            StructScan is a triage aid. A licensed structural engineer must inspect before any decision about a building.
          </p>
        </div>
      </section>
    </div>
  );
}
