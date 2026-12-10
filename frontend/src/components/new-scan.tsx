"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type Building, type Scan } from "@/lib/api";
import { placeName } from "@/lib/format";
import { CameraIcon } from "./site-nav";
import { SlowNote } from "./slow-note";
import { useApi } from "@/lib/use-api";
import { BackLink, Panel } from "./ui";

const NEW = "__new__";
const STAGES = ["Uploading the photo", "Measuring on the server"];

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Resize big phone photos before upload (keeps orientation), so uploads are fast on mobile data. */
async function prepare(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 3000 / Math.max(bmp.width, bmp.height)); // the server measures at most 3000 px
    if (scale === 1 && file.size < 4_000_000) return file; // stay under hosting upload limits
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", 0.92));
  } catch {
    return file;
  }
}

export function NewScan() {
  const router = useRouter();
  const params = useSearchParams();
  const { data: buildings } = useApi<Building[]>("/buildings");
  const fromBuilding = params.get("building"), fromLocation = params.get("location");
  const from = fromBuilding && fromLocation
    ? { href: `/buildings/${encodeURIComponent(fromBuilding)}/locations/${encodeURIComponent(fromLocation)}`, label: "Crack history" }
    : fromBuilding
      ? { href: `/buildings/${encodeURIComponent(fromBuilding)}`, label: "Building" }
      : { href: "/", label: "Home" };

  const [chosenBuilding, setBuildingId] = useState(params.get("building") ?? "");
  const [newName, setNewName] = useState("");
  const [location, setLocation] = useState(params.get("location") ? placeName(params.get("location")!) : "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [markerMm, setMarkerMm] = useState("50");
  const [takenOn, setTakenOn] = useState("");
  const [coin, setCoin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const buildingId = chosenBuilding || (buildings ? (buildings.length ? buildings[0].id : NEW) : "");

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function choosePhoto(f: File | null) {
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 900);
    return () => clearInterval(t);
  }, [busy]);

  const knownTags = useMemo(
    () => buildings?.find((b) => b.id === buildingId)?.locations.map((l) => placeName(l.location_tag)) ?? [],
    [buildings, buildingId],
  );

  const creatingBuilding = buildingId === NEW || (buildings && !buildings.some((b) => b.id === buildingId));
  const canSubmit = !!file && !!slug(location) && (!creatingBuilding || buildingId !== NEW || !!slug(newName)) && !busy;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setStage(0);
    setError(null);
    try {
      let id = buildingId;
      if (buildingId === NEW) {
        try {
          id = (await api<Building>("/buildings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: newName.trim() }),
          })).id;
        } catch (err) {
          if (err instanceof ApiError && err.code === "BUILDING_EXISTS") id = slug(newName);
          else throw err;
        }
      }
      const fd = new FormData();
      fd.append("image", await prepare(file), "crack.jpg");
      fd.append("building_id", id);
      fd.append("location_tag", location);
      fd.append("marker_size_mm", markerMm || "50");
      if (coin) fd.append("scale_mode", "coin");
      if (takenOn) fd.append("captured_at", `${takenOn}T10:00:00+05:30`);
      const scan = await api<Scan>("/scans", { method: "POST", body: fd });
      router.replace(`/scans/${scan.id}/pipeline?autoplay=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      {from && <BackLink href={from.href}>{from.label}</BackLink>}
      <h1 className={`wide text-[1.9rem] font-bold sm:text-[2.6rem] ${from ? "mt-2" : ""}`}>Scan a crack</h1>
      <p className="mt-2 max-w-[38rem] leading-relaxed text-steel sm:text-lg">
        Photograph the crack with the printed marker beside it. Datum measures its width in millimetres and compares it with earlier scans of the same spot.
      </p>

      <form onSubmit={submit} className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-5">
          <Panel>
            <StepTitle n={1}>Where is the crack?</StepTitle>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className={buildingId === NEW ? "block" : "block sm:col-span-2"}>
                <span className="text-sm font-semibold">Building</span>
                <select
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-xl border border-hairline bg-paper px-3.5 outline-none transition-colors focus:border-survey focus:ring-4 focus:ring-survey-tint"
                >
                  {buildings?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  {buildingId && buildingId !== NEW && buildings && !buildings.some((b) => b.id === buildingId) && (
                    <option value={buildingId}>{buildingId}</option>
                  )}
                  <option value={NEW}>New building…</option>
                </select>
              </label>
              {buildingId === NEW && (
                <label className="block">
                  <span className="text-sm font-semibold">Building name</span>
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Sai Niwas CHS, Wing B"
                    className="mt-1.5 h-12 w-full rounded-xl border border-hairline bg-paper px-3.5 outline-none transition-colors focus:border-survey focus:ring-4 focus:ring-survey-tint"
                    required
                  />
                </label>
              )}
              <label className="block sm:col-span-2">
                <span className="text-sm font-semibold">Spot on the wall</span>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  list="known-tags"
                  placeholder="Stair left wall"
                  className="mt-1.5 h-12 w-full rounded-xl border border-hairline bg-paper px-3.5 outline-none transition-colors focus:border-survey focus:ring-4 focus:ring-survey-tint"
                  required
                />
                <datalist id="known-tags">{knownTags.map((t) => <option key={t} value={t} />)}</datalist>
                <span className="mt-1.5 block text-sm text-steel">Use the same name every time you scan this crack, so its history lines up.</span>
              </label>
            </div>
          </Panel>

          <Panel>
            <StepTitle n={2}>Photo of the crack and the marker</StepTitle>
            <div className="mt-5" />
            <input
              ref={input}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              id="photo"
              onChange={(e) => choosePhoto(e.target.files?.[0] ?? null)}
            />
            {preview ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt="Your photo" className="max-h-[420px] w-full rounded-2xl bg-void object-contain" />
                <button type="button" onClick={() => input.current?.click()} className="btn btn-secondary btn-sm mt-3">
                  Retake photo
                </button>
              </div>
            ) : (
              <label
                htmlFor="photo"
                className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-hairline bg-slab px-6 py-14 text-center transition-colors hover:border-survey hover:bg-survey-tint/50"
              >
                <span className="grid size-14 place-items-center rounded-full bg-survey-tint text-survey">
                  <CameraIcon size={26} />
                </span>
                <span className="mt-1 text-lg font-semibold">Take or choose a photo</span>
                <span className="text-sm text-steel">On a phone this opens the camera</span>
              </label>
            )}
          </Panel>

          <details className="surface px-5 py-4 sm:px-6">
            <summary className="cursor-pointer text-sm font-semibold text-steel hover:text-graphite">More options</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm">Marker size (black square)</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <input type="number" min={10} max={200} step={0.5} value={markerMm} onChange={(e) => setMarkerMm(e.target.value)} className="w-28 h-12 rounded-xl border border-hairline bg-paper px-3.5 outline-none transition-colors focus:border-survey focus:ring-4 focus:ring-survey-tint" />
                  <span className="text-steel">mm</span>
                </div>
              </label>
              <label className="block">
                <span className="text-sm">Photo taken on</span>
                <input type="date" value={takenOn} onChange={(e) => setTakenOn(e.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-hairline bg-paper px-3.5 outline-none transition-colors focus:border-survey focus:ring-4 focus:ring-survey-tint" />
                <span className="mt-1 block text-xs text-steel">Leave empty for today. Set an earlier date to add an older photo.</span>
              </label>
              <label className="flex items-start gap-2 sm:col-span-2">
                <input type="checkbox" checked={coin} onChange={(e) => setCoin(e.target.checked)} className="mt-1" />
                <span className="text-sm">I used a ₹10 coin instead of the marker. Less accurate: no angle correction.</span>
              </label>
            </div>
          </details>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <Panel>
            <h2 className="font-semibold">For an accurate reading</h2>
            <div className="mt-4 flex gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/api/markers/aruco.png?size_mm=50&dpi=150" alt="The Datum marker" className="size-20 shrink-0 rounded-xl border border-hairline bg-paper object-contain p-1.5" />
              <ol className="list-decimal space-y-2 pl-4 text-sm leading-snug">
                <li>Tape the marker flat on the wall, right next to the crack, with its edges level.</li>
                <li>Hold the phone parallel to the wall, about 30 cm away.</li>
                <li>Keep both the marker and the whole crack in the frame.</li>
              </ol>
            </div>
            <a href="/api/markers/aruco.png?size_mm=50&dpi=300" target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm -ml-3 mt-4">
              Print the marker
            </a>
            <p className="mt-1 text-sm text-steel">Print at 100% scale and check that the black square measures 50 mm.</p>
          </Panel>

          {error && (
            <p role="alert" className="rounded-2xl px-4 py-3 text-sm font-semibold text-risk-critical" style={{ background: "color-mix(in srgb, var(--risk-critical) 14%, transparent)" }}>{error}</p>
          )}

          {/* On a phone this is a fixed action bar at the bottom, like a native app. */}
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-paper/92 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            <button
              type="submit"
              disabled={!canSubmit}
              className="btn btn-primary btn-lg w-full py-4 text-lg"
            >
              {busy && <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />}
              {busy ? `${STAGES[stage]}…` : "Measure crack"}
            </button>
            {!file && <p className="mt-2 text-center text-sm text-steel">Add a photo to continue.</p>}
            {busy && <SlowNote after={8000} className="mt-2 text-center" />}
          </div>
        </div>
      </form>
    </div>
  );
}

function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-lg font-semibold">
      <span className="readout grid size-7 place-items-center rounded-full bg-survey text-sm text-white">{n}</span>
      {children}
    </h2>
  );
}
