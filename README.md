# StructScan

**A phone-camera early warning for buildings at risk of collapse.**
Photograph a crack next to a printed marker, get its width in millimetres, rescan
every month, and see which cracks are *growing*: the signal that a building needs
an engineer before the monsoon, not after.

> NovaStark Hacks 2026 · Open Innovation track

StructScan uses **computer vision, not a trained AI model**. Every number comes from geometry and image
measurement you can follow step by step: the printed marker sets the scale, the crack is found as thin
regions darker than the wall around them, and its width is measured straight across it. That makes each
result explainable to an engineer, and it needs no training data to start.

![Tilted phone photo in, perspective-corrected measurement out](docs/images/demo-overlay.jpg)

## The problem

- India records about **1,500 deaths a year from structure collapses**. NCRB counted 1,525 in 2024; 988 of them were in residential buildings.
- Mumbai declared **134 buildings "most dangerous" (C1)** before the 2025 monsoon. **77 were still occupied.**
- Structural audits are infrequent and subjective. The Kurla building that collapsed in 2022 (19 deaths) had been declared dilapidated in 2013, yet a later private audit called it "repairable".
- Between audits nobody measures anything. **A crack that is widening matters far more than one that is merely there**, and today nobody tracks that.

## What StructScan does

1. **Measures**: segments each crack and measures its width and length in **millimetres**, using a printed ArUco marker for scale.
2. **Corrects perspective**: the marker's corners give a homography, so a phone held at an angle still measures correctly.
3. **Tracks over time**: scans are grouped by building and location (for example "stair-left-wall"); each new scan reports the change since the last one in mm per 30 days.
4. **Triages risk**: combines the width category (BRE Digest 251 crack-damage scale, 0–5) with the growth rate. A small crack that is widening fast ranks above a large one that is stable. Growth only counts when it exceeds the measurement noise floor (at least 0.2 mm) over at least 7 days, so re-photographing an unchanged crack cannot raise a false alarm. Growth currently compares the widest crack per scan, so a new false detection could look like growth; automatic crack matching fixes this (see roadmap).
5. **Is honest about its limits**: no marker means no mm values; cracks thinner than the photo can resolve are flagged; every result says it is triage, not a structural assessment.
6. **Shows the crack in 3D over time**: `/buildings/{id}/locations/{tag}/3d` builds the wall at true scale from the scans, aligned on the marker. The crack is carved in from the detected outline and coloured by the measured width at each point (`trace` in `GET /scans/{id}`). A raking-light slider sweeps a low light across the wall, the way inspectors use a torch. Playing the visits widens the groove month by month, while a digital tell-tale (the two-plate crack gauge engineers fix across cracks) shows the opening since the first scan. Position and width are measured; the groove's depth is illustrative, because a single photo cannot measure depth.

## What happens to a photo

Every scan records each step the server runs, with a picture, the real numbers and the time it took. The app replays them at `/scans/{id}/pipeline` (it opens automatically after an upload), and `GET /scans/{id}` returns them in `stages`.

| # | Step | What it does |
|---|---|---|
| 1 | Check the photo | Focus per tile, brightness, glare and contrast. Warns, never blocks. |
| 2 | Find the printed marker | Detects the 50 mm ArUco marker and its four corners. |
| 3 | Straighten the photo and set the scale | Homography from the corners: a face-on view and pixels per mm. |
| 4 | Map what is darker than the wall around it | Morphological closing minus the image, so wide shadows cancel out. |
| 5 | Pick candidate crack pixels | Hysteresis threshold set from this wall's own texture noise. |
| 6 | Keep only crack-shaped regions | Drops specks, short marks, blobs and straight even lines (joints, edges), and says why. |
| 7 | Trace each crack's centre line | Skeleton with spur pruning; length from chain-code weights. |
| 8 | Measure the width across the crack | Hundreds of perpendicular darkness profiles; width at half depth (FWHM), to a quarter pixel. |
| 9 | Read the crack pattern | Vertical, horizontal, diagonal or stepped, relative to the marker. Information only. |
| 10 | Compare with the last scan of this spot | Change in mm against the measurement noise, and the rate per 30 days. |
| 11 | Decide the risk | Damage category from the width, raised by real growth. |

## Status: what is built vs. the roadmap

| Built and tested (Round 1) | Roadmap (Grand Finale and beyond) |
|---|---|
| Marker detection with perspective rectification, plus an opt-in coin mode | 3D reconstruction from a short video (VGGT / MASt3R) to measure on a point cloud |
| Crack segmentation (classical, no model weights needed) behind a pluggable `Segmenter` interface | A learned crack model (U-Net on Crack500/DeepCrack) and SAM refinement behind the same interface |
| Sub-pixel width (FWHM across the crack), chain-code length | Automatic matching of the same crack across scans (today: user-chosen location tag) |
| Growth tracking and risk triage by location and building | Report agent (vision-language model) that drafts the engineer's report and escalates to the ward office |
| Mobile web app: guided phone capture, step-by-step replay of the measurement, measured result, crack history chart, 3D time-lapse with a digital tell-tale, priority list | Offline capture and Marathi/Hindi UI for society members |
| REST API, SQLite store, printable marker, demo data, tests | Ward-level risk map; spalling, exposed rebar and seepage detection |

## Measurement accuracy

Synthetic walls with cracks of exactly known width (0.5–8 mm, anti-aliased), concrete texture,
uneven light, lens blur and sensor noise; 5 random walls per scenario
(`uv run python -m tools.accuracy_report`):

| Scenario | Cracks found | Mean width error | Max width error | Mean length error |
|---|---|---|---|---|
| Straight-on photo, 8 px/mm | 25/25 | 0.03 mm | 0.06 mm | 1.2% |
| Tilted photo (perspective corrected) | 25/25 | 0.04 mm | 0.11 mm | 1.2% |
| Low-contrast cracks | 25/25 | 0.02 mm | 0.06 mm | 1.0% |
| Heavy blur + noise | 25/25 | 0.08 mm | 0.27 mm | 1.1% |

Results hold under phone-style JPEG compression down to quality 50 (tested). These are synthetic benchmarks. Validation on real walls against a crack-width gauge is next.
At 8 px/mm (a phone about 30 cm from the wall) the smallest reliably measurable width is about 0.5 mm.

## Crack detection on real photos

The public [DeepCrack](https://github.com/yhlleo/DeepCrack) dataset: 537 real photos of cracked concrete with
hand-drawn crack outlines (Liu et al., 2019). StructScan is not trained, so all 537 are used. Many photos are
crops of the same crack, so they are not 537 independent walls. The photos have no printed marker, so this checks
that StructScan finds cracks on real surfaces, not its millimetre accuracy. A pixel counts as correct within 2 px
of the outline (`uv run python -m tools.deepcrack_eval <DeepCrack folder>`; the dataset is not included here).

| Precision | Recall | F1 | Median F1 per photo | Crack found | Nothing found | Time per photo |
|---|---|---|---|---|---|---|
| 0.84 | 0.63 | 0.72 | 0.89 | 481 of 537 (90%) | 28 of 537 | 0.05 s |

- **Where it is strong:** thin and medium cracks, the ones monthly monitoring is for, are traced closely.
- **What it misses:** very wide, gaping cracks on rough stone, where the crack is a broad dark gap rather than a
  thin line.
- **False marks:** on 725 crack-free patches cut from the same photos (at least 20 px from any outlined crack),
  4% get a mark at least 8 mm long (the length a crack needs when the marker is in the photo, at 8 px/mm). Without
  a marker the length rule is much looser and 23% do. Many of these marks are stock-photo watermarks or road paint
  in the images; the rest are short dark fragments in rough texture. Step 6 of the replay shows every kept and
  dropped region, so a reviewer can spot one.
- **Not yet tested on real photos:** millimetre accuracy. That needs phone photos of known widths next to the
  printed marker (see the roadmap).

Learned crack models score higher on this dataset; a learned model behind the existing `Segmenter` interface is
the planned fix for wide cracks and texture fragments.

## Quick start

```bash
cd backend
uv sync
uv run python -m tools.seed_demo        # optional: 3 demo buildings with months of scans
uv run uvicorn app.main:app --reload --port 8000
```

- API docs: http://localhost:8000/docs
- Printable marker: http://localhost:8000/markers/aruco.png (or [docs/images/marker-50mm.png](docs/images/marker-50mm.png)). Print at 100% and check that the black square measures 50 mm.

```bash
curl -F image=@crack.jpg -F building_id=my-building -F location_tag=stair-left-wall \
  http://localhost:8000/scans
```

Then the web app, in a second terminal:

```bash
cd frontend
npm install
npm run dev -- --hostname 0.0.0.0     # http://localhost:3000
```

To scan from a phone on the same Wi-Fi, open `http://<your-computer's-LAN-IP>:3000`. The phone talks only to the web app, which forwards API calls to the backend.

Run the tests: `cd backend && uv run pytest`

## API

The contract lives in [`contracts/openapi.json`](contracts/openapi.json), generated from the code, with real
example responses in [`contracts/examples/`](contracts/examples/).

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/scans` | Upload a photo (multipart) and get cracks, mm measurements, growth and risk |
| `GET` | `/scans/{id}` | A stored scan |
| `GET` | `/buildings` | All buildings with their worst current risk and locations |
| `POST` | `/buildings` | Register a building (name, ward, lat/lng, year built) |
| `GET` | `/buildings/{id}` | One building |
| `GET` | `/buildings/{id}/locations/{tag}/history` | The crack-width time series and its trend |
| `GET` | `/markers/aruco.png` | Printable scale marker |

## Architecture

See [docs/architecture.md](docs/architecture.md).

```
structscan-ai/
├── backend/
│   ├── structscan/     # measurement core: quality, scale, segment, measure, pattern, risk, pipeline
│   │                   # plus trace.py (step recording) and visual.py (step pictures)
│   ├── app/            # FastAPI app, schemas (the contract), SQLite store
│   ├── tests/          # synthetic-wall generator, accuracy and API tests
│   └── tools/          # accuracy report, demo seeding, contract export
├── frontend/           # Next.js mobile web app
├── contracts/          # openapi.json + example responses (shared by backend and frontend)
└── docs/
```

## Safety note

StructScan is a triage and early-warning tool. It decides which buildings an engineer should
see first. It does not replace inspection by a licensed structural engineer.
