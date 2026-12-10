# StructScan web app

Next.js app for StructScan: what it does, phone capture, scan results, crack history and the engineer's priority list.

## Run

Start the backend first (see the root README), then:

```bash
npm install
npm run dev -- --hostname 0.0.0.0
```

Open http://localhost:3000, or `http://<LAN-IP>:3000` on a phone on the same network.

The app calls `/api/*` and `/files/*` on its own origin; `next.config.ts` forwards those to the backend at `STRUCTSCAN_API_URL` (default `http://127.0.0.1:8000`). Set that variable if the backend runs elsewhere.

## Screens

| Route | What it shows |
|---|---|
| `/` | What StructScan does, with a sample measured result (bundled in `src/lib/sample.json`) and the three capture steps |
| `/buildings` | Buildings ranked by who needs an engineer first, with the worst crack's trend |
| `/buildings/[id]` | Every monitored crack in a building |
| `/buildings/[id]/locations/[tag]` | Width over time against the damage-category boundaries, and every scan |
| `/scans/[id]` | The corrected photo with tappable cracks, the width on the damage scale, growth and risk |
| `/scans/[id]/pipeline` | Replays the server's steps on that photo, one by one, with each step's picture, numbers and timing. Opens with `?autoplay=1` after an upload, then continues to the result. Keys: arrows to step, space to pause. |
| `/scan` | Guided capture: building, crack location, photo, marker instructions |

## Code map

- `src/lib/api.ts`: types matching `contracts/openapi.json`, and the fetch wrapper
- `src/lib/format.ts`: units, dates (Asia/Kolkata), risk labels and the damage categories
- `src/components/crack-gauge.tsx`: the damage-scale gauge
- `src/components/crack-image.tsx`: photo with the crack outlines
- `src/components/history-chart.tsx`: the width-over-time chart
- `src/components/pipeline-view.tsx`: the step-by-step replay
- `src/components/width-profile-chart.tsx`: the darkness profile across the crack, with the half-depth width

Checks: `npm run lint` and `npm run build`.
