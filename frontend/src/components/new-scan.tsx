"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type Building, type Scan } from "@/lib/api";
import { placeName } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { Panel } from "./ui";

const NEW = "__new__";
const STAGES = ["Uploading the photo", "Measuring on the server"];

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Resize big phone photos before upload (keeps orientation), so uploads are fast on mobile data. */
async function prepare(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 3200 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 6_000_000) return file;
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
      router.push(`/scans/${scan.id}/pipeline?autoplay=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="wide text-3xl font-bold tracking-tight sm:text-4xl">Scan a crack</h1>
      <p className="mt-2 max-w-prose text-steel">
        Photograph the crack with the printed marker beside it. StructScan measures its width in millimetres and compares it with earlier scans of the same spot.
      </p>

      <form onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-6">
          <Panel>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={buildingId === NEW ? "block" : "block sm:col-span-2"}>
                <span className="text-sm font-semibold">Building</span>
                <select
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-hairline bg-paper px-3 py-2.5"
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
                    className="mt-1.5 w-full rounded-md border border-hairline px-3 py-2.5"
                    required
                  />
                </label>
              )}
              <label className="block sm:col-span-2">
                <span className="text-sm font-semibold">Where is the crack?</span>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  list="known-tags"
                  placeholder="Stair left wall"
                  className="mt-1.5 w-full rounded-md border border-hairline px-3 py-2.5"
                  required
                />
                <datalist id="known-tags">{knownTags.map((t) => <option key={t} value={t} />)}</datalist>
                <span className="mt-1 block text-xs text-steel">Use the same name every time you scan this crack, so its history lines up.</span>
              </label>
            </div>
          </Panel>

          <Panel>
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
                <img src={preview} alt="Your photo" className="max-h-[420px] w-full rounded-lg bg-graphite object-contain" />
                <button type="button" onClick={() => input.current?.click()} className="mt-3 rounded-md border border-hairline px-3 py-2 text-sm font-semibold hover:bg-slab">
                  Retake photo
                </button>
              </div>
            ) : (
              <label
                htmlFor="photo"
                className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-hairline px-6 py-14 text-center hover:border-survey hover:bg-survey-tint/40"
              >
                <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" className="text-survey">
                  <rect x="4" y="10" width="32" height="24" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
                  <circle cx="20" cy="22" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M14 10l3-4h6l3 4" fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
                <span className="text-lg font-semibold">Take or choose a photo</span>
                <span className="text-sm text-steel">On a phone this opens the camera</span>
              </label>
            )}
          </Panel>

          <details className="rounded-xl bg-paper px-5 py-4 shadow-[0_1px_0_var(--hairline)]">
            <summary className="cursor-pointer text-sm font-semibold">More options</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm">Marker size (black square)</span>
                <div className="mt-1.5 flex items-center gap-2">
                  <input type="number" min={10} max={200} step={0.5} value={markerMm} onChange={(e) => setMarkerMm(e.target.value)} className="w-28 rounded-md border border-hairline px-3 py-2" />
                  <span className="text-steel">mm</span>
                </div>
              </label>
              <label className="block">
                <span className="text-sm">Photo taken on</span>
                <input type="date" value={takenOn} onChange={(e) => setTakenOn(e.target.value)} className="mt-1.5 w-full rounded-md border border-hairline px-3 py-2" />
                <span className="mt-1 block text-xs text-steel">Leave empty for today. Set an earlier date to add an older photo.</span>
              </label>
              <label className="flex items-start gap-2 sm:col-span-2">
                <input type="checkbox" checked={coin} onChange={(e) => setCoin(e.target.checked)} className="mt-1" />
                <span className="text-sm">I used a ₹10 coin instead of the marker. Less accurate: no angle correction.</span>
              </label>
            </div>
          </details>
        </div>

        <div className="space-y-4 lg:sticky lg:top-6">
          <Panel>
            <h2 className="font-semibold">For an accurate reading</h2>
            <div className="mt-4 flex gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/api/markers/aruco.png?size_mm=50&dpi=150" alt="The StructScan marker" className="size-20 shrink-0 rounded border border-hairline bg-paper object-contain p-1" />
              <ol className="list-decimal space-y-1.5 pl-4 text-sm">
                <li>Tape the marker flat on the wall, right next to the crack, with its edges level.</li>
                <li>Hold the phone parallel to the wall, about 30 cm away.</li>
                <li>Keep both the marker and the whole crack in the frame.</li>
              </ol>
            </div>
            <a href="/api/markers/aruco.png?size_mm=50&dpi=300" target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm font-semibold text-survey hover:underline">
              Print the marker
            </a>
            <p className="mt-1 text-xs text-steel">Print at 100% scale and check that the black square measures 50 mm.</p>
          </Panel>

          {error && (
            <p role="alert" className="rounded-lg border-l-4 border-risk-critical bg-paper px-4 py-3 text-sm font-semibold text-risk-critical">{error}</p>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full rounded-lg bg-survey px-5 py-4 text-lg font-semibold text-paper hover:bg-survey/90 disabled:cursor-not-allowed disabled:bg-steel/40"
          >
            {busy ? `${STAGES[stage]}…` : "Measure crack"}
          </button>
          {!file && <p className="text-center text-sm text-steel">Add a photo to continue.</p>}
        </div>
      </form>
    </div>
  );
}
