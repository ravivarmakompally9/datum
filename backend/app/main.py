"""StructScan AI HTTP API.

Run:  uv run uvicorn app.main:app --reload --port 8000
Docs: http://localhost:8000/docs
"""

from __future__ import annotations

import io
import os
import secrets
import time
from pathlib import Path
from typing import Annotated

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image

from structscan import analyze, load_image
from structscan.risk import ACTIVE_GROWTH_MM_PER_30D, LEVELS, MIN_CHANGE_MM, assess, growth_significance, width_category
from structscan.scale import ARUCO_DICT_ID, DEFAULT_COIN_MM, DEFAULT_MARKER_MM

from .schemas import (
    Building, BuildingIn, ErrorResponse, LocationHistory, ScanResult,
)
from .store import Store, now_iso, parse_iso, slug, to_iso

MAX_UPLOAD_BYTES = 25 * 1024 * 1024

app = FastAPI(
    title="StructScan AI API",
    version="0.1.0",
    description=(
        "Measure cracks in millimetres from a phone photo, track them over time and triage building risk. "
        "Put the printed ArUco marker (GET /markers/aruco.png) next to the crack for mm accuracy."
    ),
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("STRUCTSCAN_CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
store = Store()
app.mount("/files", StaticFiles(directory=store.files_dir), name="files")

ERRORS = {404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}, 422: {"model": ErrorResponse}}


class ApiError(HTTPException):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(status_code=status, detail={"code": code, "message": message})


@app.exception_handler(HTTPException)
async def http_error(_: Request, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, dict) else {"code": "HTTP_ERROR", "message": str(exc.detail)}
    return JSONResponse(status_code=exc.status_code, content={"error": detail})


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", []))
    msg = f"{where}: {first.get('msg', 'invalid request')}"
    return JSONResponse(status_code=422, content={"error": {"code": "VALIDATION_ERROR", "message": msg}})


# ---------------------------------------------------------------- helpers

def _file_url(scan_id: str, name: str) -> str:
    return f"/files/scans/{scan_id}/{name}"


def _trend(points: list[dict]) -> dict:
    measured = [p for p in points if p["max_width_mm"] is not None]
    if len(measured) < 2:
        latest = measured[-1]["max_width_mm"] if measured else None
        return {"status": "insufficient_data", "first_max_width_mm": latest, "latest_max_width_mm": latest,
                "change_mm": None, "rate_mm_per_30d": None, "significant": False, "days_covered": 0.0}
    first, last = measured[0], measured[-1]
    days = (parse_iso(last["captured_at"]) - parse_iso(first["captured_at"])).total_seconds() / 86400
    change = round(last["max_width_mm"] - first["max_width_mm"], 2)
    rate, significant = growth_significance(change, days, MIN_CHANGE_MM)
    if rate is None:
        status = "insufficient_data"
    else:
        status = "growing" if significant and rate >= ACTIVE_GROWTH_MM_PER_30D else "stable"
    return {"status": status, "first_max_width_mm": first["max_width_mm"],
            "latest_max_width_mm": last["max_width_mm"], "change_mm": change,
            "rate_mm_per_30d": rate, "significant": significant, "days_covered": round(days, 1)}


def _building_out(b: dict) -> dict:
    rows = store.location_rows(b["id"])
    by_tag: dict[str, list[dict]] = {}
    for r in rows:
        by_tag.setdefault(r["location_tag"], []).append(r)
    locations = []
    worst = None
    for tag, pts in by_tag.items():
        latest = pts[-1]
        locations.append({
            "location_tag": tag, "scan_count": len(pts), "latest_scan_id": latest["id"],
            "latest_captured_at": latest["captured_at"], "latest_max_width_mm": latest["max_width_mm"],
            "latest_risk_level": latest["risk_level"], "trend_status": _trend(pts)["status"],
        })
        if latest["risk_level"] and (worst is None or LEVELS.index(latest["risk_level"]) > LEVELS.index(worst)):
            worst = latest["risk_level"]
    return {**b, "scan_count": len(rows), "risk_level": worst, "locations": locations}


def _ensure_building(building_id: str) -> dict:
    b = store.get_building(building_id)
    if b is None:
        b = store.insert_building({"id": building_id, "name": building_id, "address": None, "ward": None,
                                   "lat": None, "lng": None, "year_built": None})
    return b


# ---------------------------------------------------------------- routes

@app.get("/", include_in_schema=False)
def test_console() -> FileResponse:
    """Prototype test page (the full app lives in frontend/)."""
    return FileResponse(Path(__file__).parent / "static" / "try.html")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "version": app.version}


@app.post("/buildings", response_model=Building, status_code=201, responses=ERRORS)
def create_building(body: BuildingIn) -> dict:
    building_id = slug(body.id or body.name) or f"bld-{secrets.token_hex(3)}"
    if store.get_building(building_id):
        raise ApiError(409, "BUILDING_EXISTS", f"A building with id '{building_id}' already exists.")
    b = store.insert_building({**body.model_dump(), "id": building_id})
    return _building_out(b)


@app.get("/buildings", response_model=list[Building])
def list_buildings() -> list[dict]:
    return [_building_out(b) for b in store.list_buildings()]


@app.get("/buildings/{building_id}", response_model=Building, responses=ERRORS)
def get_building(building_id: str) -> dict:
    b = store.get_building(building_id)
    if b is None:
        raise ApiError(404, "BUILDING_NOT_FOUND", f"No building '{building_id}'.")
    return _building_out(b)


@app.get("/buildings/{building_id}/locations/{location_tag}/history", response_model=LocationHistory, responses=ERRORS)
def location_history(building_id: str, location_tag: str) -> dict:
    if store.get_building(building_id) is None:
        raise ApiError(404, "BUILDING_NOT_FOUND", f"No building '{building_id}'.")
    rows = store.location_rows(building_id, slug(location_tag))
    if not rows:
        raise ApiError(404, "LOCATION_NOT_FOUND", f"No scans at '{location_tag}' for building '{building_id}'.")
    points = [{
        "scan_id": r["id"], "captured_at": r["captured_at"], "max_width_mm": r["max_width_mm"],
        "total_length_mm": r["total_length_mm"], "crack_count": r["crack_count"],
        "risk_level": r["risk_level"], "overlay_url": _file_url(r["id"], "overlay.jpg"),
    } for r in rows]
    return {"building_id": building_id, "location_tag": slug(location_tag), "points": points, "trend": _trend(rows)}


@app.post("/scans", response_model=ScanResult, status_code=201, responses=ERRORS)
async def create_scan(
    image: Annotated[UploadFile, File(description="JPEG/PNG photo of the crack, ideally with the printed marker beside it.")],
    building_id: Annotated[str, Form(description="Building slug. Created automatically if new.")],
    location_tag: Annotated[str, Form(description="Where on the building, e.g. 'stair-left-wall'. Same tag = same crack over time.")],
    marker_size_mm: Annotated[float, Form(gt=5, lt=500)] = DEFAULT_MARKER_MM,
    coin_diameter_mm: Annotated[float, Form(gt=5, lt=100)] = DEFAULT_COIN_MM,
    scale_mode: Annotated[str, Form(pattern="^(auto|aruco|coin|none)$", description="auto = printed marker only; coin = the user placed a coin instead (approximate, no perspective correction).")] = "auto",
    captured_at: Annotated[str | None, Form(description="ISO 8601 time the photo was taken. Defaults to now.")] = None,
) -> dict:
    started = time.perf_counter()
    data = await image.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise ApiError(422, "IMAGE_TOO_LARGE", "Images must be under 25 MB.")
    try:
        img = load_image(data)
    except ValueError as e:
        raise ApiError(422, "INVALID_IMAGE", str(e))

    b_id, tag = slug(building_id), slug(location_tag)
    if not b_id or not tag:
        raise ApiError(422, "VALIDATION_ERROR", "building_id and location_tag must contain letters or digits.")
    try:
        captured = to_iso(parse_iso(captured_at)) if captured_at else now_iso()
    except ValueError:
        raise ApiError(422, "VALIDATION_ERROR", "captured_at must be an ISO 8601 date-time.")
    _ensure_building(b_id)

    a = analyze(img, marker_mm=marker_size_mm, coin_mm=coin_diameter_mm, scale_mode=scale_mode)

    scan_id = f"scn_{secrets.token_hex(5)}"
    folder = store.scan_dir(scan_id)
    cv2.imwrite(str(folder / "original.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(str(folder / "rectified.jpg"), a.scale.rectified, [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(str(folder / "overlay.jpg"), a.overlay, [cv2.IMWRITE_JPEG_QUALITY, 88])
    cv2.imwrite(str(folder / "mask.png"), a.mask)

    warnings = [{"code": w.code, "message": w.message} for w in a.scale.warnings]
    cracks = []
    for c in a.cracks:
        w_mm = a.mm(c.width_max_px)
        cat = width_category(w_mm) if w_mm is not None else None
        cracks.append({
            "id": c.id, "width_max_mm": w_mm, "width_median_mm": a.mm(c.width_median_px),
            "length_mm": a.mm(c.length_px), "width_max_px": _r(c.width_max_px),
            "width_median_px": _r(c.width_median_px), "length_px": round(c.length_px, 1),
            "below_resolution": a.below_resolution(c),
            "width_category": cat[0] if cat else None, "category_label": cat[1] if cat else None,
            "confidence": c.confidence, "polygon": [[round(x, 1), round(y, 1)] for x, y in c.polygon],
            "bbox": [int(v) for v in c.bbox], "widest_point": c.widest_point,
        })
    if any(c["below_resolution"] for c in cracks):
        warnings.append({"code": "BELOW_RESOLUTION", "message": (
            f"Some cracks are thinner than this photo can measure (about {a.resolution_limit_mm} mm). "
            "Move the phone closer for an exact reading.")})
    if not cracks:
        warnings.append({"code": "NO_CRACKS_FOUND", "message": "No cracks were detected in this photo."})

    widths = [c["width_max_mm"] for c in cracks if c["width_max_mm"] is not None]
    lengths = [c["length_mm"] for c in cracks if c["length_mm"] is not None]
    max_width = max(widths) if widths else None
    summary = {"crack_count": len(cracks), "max_width_mm": max_width,
               "total_length_mm": round(sum(lengths), 1) if lengths else None}

    growth = None
    prev = store.previous_scan(b_id, tag, captured)
    if prev is not None:
        days = (parse_iso(captured) - parse_iso(prev["captured_at"])).total_seconds() / 86400
        prev_w = prev["summary"]["max_width_mm"]
        change = round(max_width - prev_w, 2) if max_width is not None and prev_w is not None else None
        noise_floor = max(MIN_CHANGE_MM, a.resolution_limit_mm or 0.0,
                          (prev.get("scale") or {}).get("resolution_limit_mm") or 0.0)
        rate, significant = growth_significance(change, days, noise_floor)
        growth = {"previous_scan_id": prev["id"], "previous_captured_at": prev["captured_at"],
                  "days_since_previous": round(days, 1), "previous_max_width_mm": prev_w,
                  "max_width_change_mm": change, "rate_mm_per_30d": rate,
                  "noise_floor_mm": round(noise_floor, 2), "significant": significant}

    risk = None
    if max_width is not None:
        effective_rate = None
        if growth and growth["rate_mm_per_30d"] is not None:
            effective_rate = growth["rate_mm_per_30d"] if growth["significant"] else 0.0
        r = assess(max_width, effective_rate, has_previous=growth is not None)
        risk = {"level": r.level, "width_category": r.width_category, "category_label": r.category_label,
                "reasons": r.reasons, "disclaimer": r.disclaimer}

    h, w = a.scale.rectified.shape[:2]
    result = {
        "id": scan_id, "building_id": b_id, "location_tag": tag, "captured_at": captured,
        "created_at": now_iso(),
        "scale": {
            "source": a.scale.source, "px_per_mm": _r(a.px_per_mm, 3),
            "reference_size_mm": a.scale.reference_size_mm, "confidence": a.scale.confidence,
            "perspective_corrected": a.scale.homography is not None,
            "resolution_limit_mm": a.resolution_limit_mm, "reference_polygon": a.scale.reference_polygon,
        },
        "image": {
            "width": w, "height": h, "original_url": _file_url(scan_id, "original.jpg"),
            "rectified_url": _file_url(scan_id, "rectified.jpg"),
            "overlay_url": _file_url(scan_id, "overlay.jpg"), "mask_url": _file_url(scan_id, "mask.png"),
        },
        "cracks": cracks, "summary": summary, "growth": growth, "risk": risk, "warnings": warnings,
        "processing_ms": int((time.perf_counter() - started) * 1000),
    }
    store.insert_scan(result)
    return result


@app.get("/scans/{scan_id}", response_model=ScanResult, responses=ERRORS)
def get_scan(scan_id: str) -> dict:
    s = store.get_scan(scan_id)
    if s is None:
        raise ApiError(404, "SCAN_NOT_FOUND", f"No scan '{scan_id}'.")
    return s


@app.get("/markers/aruco.png", responses={200: {"content": {"image/png": {}}}}, response_class=Response)
def printable_marker(
    size_mm: Annotated[float, Query(gt=10, le=200)] = DEFAULT_MARKER_MM,
    dpi: Annotated[int, Query(ge=150, le=600)] = 300,
) -> Response:
    """A printable marker. Print at 100% scale and check the black square measures ``size_mm``."""
    side = int(round(size_mm / 25.4 * dpi))
    margin = side // 4
    dictionary = cv2.aruco.getPredefinedDictionary(ARUCO_DICT_ID)
    marker = cv2.aruco.generateImageMarker(dictionary, 0, side)
    text_h = max(40, side // 6)
    canvas = np.full((side + 2 * margin + text_h, side + 2 * margin), 255, np.uint8)
    canvas[margin:margin + side, margin:margin + side] = marker
    cv2.rectangle(canvas, (1, 1), (canvas.shape[1] - 2, side + 2 * margin - 2), 180, 1)  # cut line
    cv2.putText(canvas, f"StructScan marker - black square = {size_mm:g} mm - print at 100%",
                (margin // 2, side + 2 * margin + text_h // 2), cv2.FONT_HERSHEY_SIMPLEX,
                side / 900, 80, max(1, side // 400), cv2.LINE_AA)
    buf = io.BytesIO()
    Image.fromarray(canvas).save(buf, format="PNG", dpi=(dpi, dpi))  # DPI tag so 100% print is true size
    return Response(content=buf.getvalue(), media_type="image/png",
                    headers={"Content-Disposition": f'inline; filename="structscan-marker-{size_mm:g}mm.png"'})


def _r(v: float | None, nd: int = 2) -> float | None:
    return None if v is None else round(float(v), nd)
