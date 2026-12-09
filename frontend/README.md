# StructScan web app

Next.js app for StructScan: the engineer's priority queue, phone capture, scan results and crack history.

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
| `/` | Buildings ranked by who needs an engineer first, with the worst crack's trend and a risk map |
| `/buildings/[id]` | Every monitored crack in a building |
| `/buildings/[id]/locations/[tag]` | Width over time against the damage-category boundaries, and every scan |
| `/scans/[id]` | The corrected photo with tappable cracks, the width on the damage scale, growth and risk |
| `/scan` | Guided capture: building, crack location, photo, marker instructions |

## Code map

- `src/lib/api.ts`: types matching `contracts/openapi.json`, and the fetch wrapper
- `src/lib/format.ts`: units, dates (Asia/Kolkata), risk labels and the damage categories
- `src/components/crack-gauge.tsx`: the damage-scale gauge
- `src/components/crack-image.tsx`: photo with the crack outlines
- `src/components/history-chart.tsx`: the width-over-time chart

Checks: `npm run lint` and `npm run build`.
