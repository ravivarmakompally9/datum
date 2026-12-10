# Architecture

## Measurement pipeline (built)

```mermaid
flowchart LR
    A[Phone photo<br/>+ printed marker] --> B[Scale reference<br/>ArUco / coin]
    B -->|homography| C[Perspective<br/>rectification]
    C --> D[Crack segmentation<br/>pluggable Segmenter]
    D --> E[Measurement<br/>FWHM width, chain-code length]
    E --> F[Growth vs.<br/>previous scan]
    F --> G[Risk triage<br/>width category + growth]
    G --> H[(SQLite<br/>buildings, scans)]
    H --> I[REST API]
    I --> J[Mobile web app<br/>scan, history, map]
```

| Stage | File | How it works |
|---|---|---|
| Scale | `backend/structscan/scale.py` | Detects a DICT_4X4_50 ArUco marker (retrying on denoised and 2x-upscaled copies). Its 4 corners give a homography that maps the wall to a fronto-parallel view at a known px/mm. Coin mode (opt-in only): Hough circle at a known diameter, no perspective correction, lower confidence. |
| Segmentation | `backend/structscan/segment.py` | Local darkness = morphological closing − image (the closing erases dark features narrower than ~2.5× the largest crack width). Hysteresis threshold at 6σ/3σ of robust noise, then components are kept only if long and elongated. The marker and anything outside the photo are masked out. |
| Measurement | `backend/structscan/measure.py` | Fill holes and smooth the crack mask, skeletonize it and prune short side branches. At up to 400 skeleton points, take the local direction by PCA, sample the darkness profile across the crack (0.25 px steps) and measure its full width at half maximum against a local baseline. Max width = 95th percentile. Length uses Kulpa chain-code weights. Detections without a valid width profile (edges, steps) are dropped. |
| Risk | `backend/structscan/risk.py` | BRE Digest 251 width category (0–5) sets the base level; growth ≥ 0.2 mm/30 days raises it one level, ≥ 1 mm/30 days two levels. A change counts only if it exceeds the noise floor (max of 0.2 mm and both scans' resolution limits) over ≥ 7 days. |
| API | `backend/app/` | FastAPI. Pydantic schemas are the contract; `tools/export_contract.py` generates `contracts/openapi.json` and real examples. |

### Why FWHM instead of mask width

A mask's width depends on the threshold. The width at half the crack's darkness does not: for a
crack wider than the lens blur, FWHM equals the true width. For cracks thinner than about 4 px,
blur dominates, so those are flagged `below_resolution` and the user is told to move closer.

## Grand Finale extensions (planned)

```mermaid
flowchart LR
    V[30 s phone video] --> R[Feed-forward 3D reconstruction<br/>VGGT / MASt3R]
    R --> P[Point cloud + camera poses]
    P --> S[Defect segmentation<br/>learned model + SAM]
    S --> M[Measure on 3D surface]
    M --> X[Register to last month's scan<br/>automatic crack matching]
    X --> AG[Report agent<br/>draft audit report, escalate]
    AG --> W[Ward risk map]
```

- **3D**: reconstruct the wall from video so measurements no longer depend on a flat-wall assumption.
- **Learned segmentation**: a crack U-Net plus SAM behind the existing `Segmenter` protocol, so the measurement code does not change.
- **Agent**: a vision-language model turns measurements, building age and history into a draft report for the engineer and sends alerts to the society and ward office.
- **Data flywheel**: every reviewed scan becomes a labelled crack sample (mask + mm width).
