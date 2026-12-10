import Link from "next/link";
import { CrackField } from "@/components/crack-field";
import { RiskTag } from "@/components/ui";
import { mm } from "@/lib/format";
import sample from "@/lib/sample.json";
import { CameraIcon } from "@/components/site-nav";

const DEMO = "/buildings/sai-niwas-b/locations/stair-left-wall";
const MARKER = "/api/markers/aruco.png?size_mm=50&dpi=300";
const WIDEST = Math.max(...sample.scan.cracks.map((c) => c.width_max_mm ?? 0));
const RISK = sample.scan.risk?.level as Parameters<typeof RiskTag>[0]["level"];

const SUPPORTING = [
  { src: "/sample/stages/marker.jpg", alt: "The printed marker outlined in green beside two cracks", caption: "The 50 mm marker gives the photo its scale" },
  { src: "/sample/stages/length.jpg", alt: "Each crack traced along its centre line, both 60 mm long", caption: "Each crack traced along its middle, about 60 mm long" },
];

// Two full-screen pages: the crack field, then one real scan in pictures.
export default function Home() {
  return (
    <div className="home-pages">
      <section className="home-page flex overflow-hidden">
        <CrackField />
        <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-end px-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-28 sm:px-6 sm:pb-20">
          <div data-mesh-quiet className="pointer-events-auto max-w-[44rem]">
            <h1 className="rise text-[2.75rem] font-semibold leading-[0.98] tracking-[-0.045em] sm:text-[4.25rem] lg:text-[5.25rem]">
              Is that crack getting wider?
            </h1>
            <p className="rise rise-2 mt-5 max-w-[32rem] text-lg leading-relaxed text-steel sm:text-xl">
              Photograph it next to the printed marker. You get its width in millimetres, and whether it has
              grown since the last photo.
            </p>
            <div className="rise rise-3 mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link href="/scan" className="btn btn-primary btn-lg">
                <CameraIcon size={18} />
                Scan a crack
              </Link>
              <a href={MARKER} className="text-[0.95rem] font-medium text-graphite underline decoration-survey decoration-2 underline-offset-[6px] hover:text-survey">
                Print the 50 mm marker
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="home-page flex items-center" aria-labelledby="scan-pictures">
        <div className="mx-auto w-full max-w-5xl px-5 pb-[calc(6.25rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 id="scan-pictures" className="text-[1.75rem] font-semibold tracking-[-0.03em] sm:text-[2.25rem]">
                A stairwell wall, scanned
              </h2>
              <p className="mt-2 hidden max-w-xl leading-relaxed text-steel sm:block">
                Two cracks beside the printed marker, measured from one phone photo.
              </p>
            </div>
            <Link href={DEMO} className="btn btn-secondary btn-md">
              See how this crack has changed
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
              <span className="hidden sm:inline">Colour shows the width along each crack</span>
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
