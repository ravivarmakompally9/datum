# StructScan AI frontend: build spec

Mobile-first web app for residents, housing societies and ward engineers. It talks to the
FastAPI backend in `../backend`. **The API contract is fixed**: build against
[`../contracts/openapi.json`](../contracts/openapi.json) and the real responses in
[`../contracts/examples/`](../contracts/examples/).

## Rules for whoever builds this

- Work only inside `frontend/`. Do not edit `backend/`, `contracts/` or anything else.
  If the contract seems wrong or something is missing, write it in `frontend/CONTRACT_NOTES.md`; don't work around it in the backend.
- Work on the branch `codex/frontend` and open a pull request into `main`.
- No secrets in the repo. Configuration goes in environment variables, documented in `frontend/.env.example`.

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Types generated from the contract: `openapi-typescript ../contracts/openapi.json -o src/lib/api-types.ts`
- Charts: Recharts. Map: Leaflet + react-leaflet with OpenStreetMap tiles (no API key).
- `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). Image URLs in responses (`overlay_url` etc.) are paths on the API: prefix them with this base.
- `NEXT_PUBLIC_USE_MOCKS=true` serves every call from `contracts/examples/` (copy the JSON into `src/mocks/`), so the UI works with no backend. The images those examples reference are real and live in `contracts/examples/files/`, at the same paths as the API's `/files/...`: copy that folder to `public/files/` and, in mock mode, use an empty API base so `/files/scans/...` resolves locally.

## Screens

1. **Dashboard** (`/`)
   - Buildings sorted by risk (critical first). Each card shows name, ward, risk badge, scan count and the number of growing locations.
   - Toggle between list and **map**, with pins coloured by risk; skip buildings without lat/lng.
   - Data: `GET /buildings`
2. **Building** (`/buildings/[id]`)
   - Header with name, address, ward, year built and risk badge.
   - One row per location: latest max width (mm), trend status (`growing` stands out), a sparkline, and the last scan date.
   - A "New scan" button.
   - Data: `GET /buildings/{id}`, plus `.../history` for the sparklines.
3. **New scan** (`/scan/new?building=...&location=...`)
   - Pick a building (or type a new id); location tag field with suggestions from existing tags.
   - Camera capture with `<input type="file" accept="image/*" capture="environment">` and a preview.
   - A short checklist before capture: "Marker flat on the wall next to the crack · phone parallel to the wall · about 30 cm away", with a link to `GET /markers/aruco.png`.
   - Submit as multipart `POST /scans`. While it runs, show progress text ("Finding marker → Measuring cracks → Checking history"). On error, show `error.message` from the `{error: {code, message}}` envelope.
4. **Scan result** (`/scans/[id]`)
   - The **hero is the measurement**: the widest crack in large type (e.g. "3.65 mm"), the risk badge, and the growth ("+1.40 mm in 31 days, 1.35 mm / 30 days") when `growth` is not null.
   - The rectified image (`image.rectified_url`) with an **SVG layer** drawing each crack's `polygon` in its category colour. Tap a crack to see its width, length and confidence; `widest_point` gets a marker. Pinch/zoom on mobile. (`image.overlay_url` is a pre-rendered fallback.)
   - Risk card: `risk.reasons` as a list and `risk.disclaimer` always visible.
   - Show `warnings` prominently. `NO_SCALE_REFERENCE` means no mm values: show px and a "Rescan with marker" button. `BELOW_RESOLUTION`: "move closer".
   - A table of cracks (id, max width, median width, length, category label, confidence).
   - Data: the `POST /scans` response, or `GET /scans/{id}`.
5. **Location history** (`/buildings/[id]/locations/[tag]`)
   - Line chart of `max_width_mm` over `captured_at`, with dashed reference lines at 1, 5 and 15 mm (the category boundaries).
   - A trend card from `trend` (status, change, rate per 30 days, days covered).
   - A timeline of scan thumbnails (`overlay_url`) linking to each scan.
   - Data: `GET /buildings/{id}/locations/{tag}/history`

## Design direction

Civic safety tool, not a SaaS dashboard: calm, high contrast, numbers first, readable outdoors on a phone.

- **Risk colours**: low `#3B8F4F`, medium `#D99A00`, high `#E0661B`, critical `#C62828`. Always pair colour with a text label.
- Use a tabular-figure font for measurements, and always show units.
- Layout: 375 px first, then scale up; the dashboard map goes side by side on desktop.
- Respect `prefers-reduced-motion`; aim for WCAG AA contrast.

## Done means

- `npm run build` and `npm run lint` pass.
- All 5 screens work with `NEXT_PUBLIC_USE_MOCKS=true` and against the real backend (`cd ../backend && uv run python -m tools.seed_demo && uv run uvicorn app.main:app --port 8000`).
- A real phone photo can be captured and uploaded from a mobile browser on the same network.
- `frontend/README.md` gains a "Run" section.
