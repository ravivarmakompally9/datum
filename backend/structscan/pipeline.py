"""End-to-end analysis of one photo: scale -> rectify -> segment -> measure -> render."""

from __future__ import annotations

import os

import time
from dataclasses import dataclass, field

import cv2
import numpy as np

from . import visual
from .measure import Crack, measure_all
from .pattern import classify
from .quality import SHARP_OK, SHARP_POOR, Quality, assess_quality
from .risk import width_category
from .scale import DEFAULT_COIN_MM, DEFAULT_MARKER_MM, ScaleResult, estimate_scale
from .segment import ClassicalSegmenter, Segmenter
from .trace import Trace

# Lower it on small servers: memory grows with the photo (STRUCTSCAN_MAX_INPUT_SIDE).
MAX_INPUT_SIDE = int(os.environ.get("STRUCTSCAN_MAX_INPUT_SIDE", "4000"))
MIN_WIDTH_SAMPLES = 5  # a real crack yields a dark profile along its length; edges and steps do not
RESOLUTION_LIMIT_PX = 4.0  # below ~4 px, measured width is dominated by lens blur and pixel size
# A mortar joint or tile edge is long, ruler-straight and even in width; real cracks wander and vary.
JOINT_MIN_LENGTH_MM = 100.0
JOINT_MIN_STRAIGHTNESS = 0.995
JOINT_MAX_WIDTH_CV = 0.10

CATEGORY_COLORS = {  # BGR
    0: (120, 200, 80), 1: (120, 200, 80), 2: (0, 200, 255),
    3: (0, 120, 255), 4: (40, 40, 230), 5: (40, 40, 230),
}
NO_SCALE_COLOR = (255, 160, 60)


@dataclass
class Analysis:
    scale: ScaleResult
    cracks: list[Crack]
    mask: np.ndarray  # uint8 0/255, rectified coords
    overlay: np.ndarray  # BGR, rectified coords
    quality: Quality | None = None
    patterns: dict[int, dict] = field(default_factory=dict)  # crack id -> pattern

    @property
    def px_per_mm(self) -> float | None:
        return self.scale.px_per_mm

    @property
    def resolution_limit_mm(self) -> float | None:
        """Smallest width this photo can measure reliably."""
        if not self.px_per_mm:
            return None
        return round(float(RESOLUTION_LIMIT_PX / self.px_per_mm), 2)

    def below_resolution(self, c: Crack) -> bool:
        return c.width_max_px is not None and c.width_max_px < RESOLUTION_LIMIT_PX

    def mm(self, px: float | None) -> float | None:
        if px is None or not self.px_per_mm:
            return None
        return round(float(px / self.px_per_mm), 2)


def load_image(data: bytes) -> np.ndarray:
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not read the image. Upload a JPEG or PNG photo.")
    h, w = img.shape[:2]
    if max(h, w) > MAX_INPUT_SIDE:
        f = MAX_INPUT_SIDE / max(h, w)
        img = cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)
    return img


def _straightness(c: Crack) -> float:
    """Span of the centre line along its main axis divided by its traced length (1.0 = ruler-straight)."""
    pts = c.centerline
    if len(pts) < 8 or c.length_px <= 0:
        return 0.0
    q = pts - pts.mean(axis=0)
    _, vecs = np.linalg.eigh(q.T @ q)
    proj = q @ vecs[:, -1]
    return float((proj.max() - proj.min()) / c.length_px)


def _rejection(c: Crack, px_per_mm: float | None) -> str | None:
    if c.width_samples < MIN_WIDTH_SAMPLES:
        return "no dark line across it"
    if px_per_mm and c.length_px / px_per_mm >= JOINT_MIN_LENGTH_MM and len(c.samples) >= 10:
        ws = np.array([s[2] for s in c.samples])
        cv = float(ws.std() / max(ws.mean(), 1e-6))
        if _straightness(c) >= JOINT_MIN_STRAIGHTNESS and cv <= JOINT_MAX_WIDTH_CV:
            return "straight, even line: joint or edge"
    return None


def _marker_corners_in_photo(scale: ScaleResult) -> np.ndarray | None:
    if scale.homography is None or not scale.reference_polygon:
        return None
    pts = np.array(scale.reference_polygon, np.float64).reshape(1, -1, 2)
    return cv2.perspectiveTransform(pts, np.linalg.inv(scale.homography))[0]


def analyze(
    img: np.ndarray,
    marker_mm: float = DEFAULT_MARKER_MM,
    coin_mm: float = DEFAULT_COIN_MM,
    scale_mode: str = "auto",
    segmenter: Segmenter | None = None,
    trace: Trace | None = None,
) -> Analysis:
    if trace is not None:
        trace.restart_clock()

    quality = assess_quality(img)
    if trace is not None:
        h0, w0 = img.shape[:2]
        verdict = "Good enough to measure." if not quality.issues else " ".join(m for _, m in quality.issues)
        trace.add(
            "quality", "Check the photo",
            f"{w0} x {h0} photo. Focus is checked tile by tile: green tiles hold sharp detail (usually the "
            f"marker and the crack). Brightness and glare are checked too. {verdict}",
            image=lambda: visual.draw_quality(img, quality.tile_sharpness, SHARP_OK, SHARP_POOR),
            metrics=[("Photo size", f"{w0} x {h0}"), ("Sharpness", f"{quality.sharpness:.0f} (good from {SHARP_OK:.0f})"),
                     ("Brightness", f"{quality.brightness:.0f} of 255"), ("Contrast", f"{quality.contrast:.0f}"),
                     ("Washed-out pixels", f"{quality.bright_clip_pct:.1f}%")],
            status=quality.verdict,
            details={"issues": [m for _, m in quality.issues]},
        )

    scale = estimate_scale(img, marker_mm, coin_mm, scale_mode)
    if trace is not None:
        corners = _marker_corners_in_photo(scale)
        if scale.source == "aruco":
            side_px = marker_mm * scale.px_per_mm
            trace.add(
                "marker", "Find the printed marker",
                f"Found the {marker_mm:.0f} mm marker by its black-and-white code. Its four corners "
                "are now known to a fraction of a pixel, which gives both the scale and the camera angle.",
                image=lambda: visual.draw_marker(img, corners),
                metrics=[("Marker size", f"{marker_mm:.0f} mm"), ("Detection confidence", f"{scale.confidence:.0%}")],
                details={"corners": corners.round(1).tolist() if corners is not None else None},
            )
            trace.add(
                "rectify", "Straighten the photo and set the scale",
                f"The marker must be a perfect square, so the whole photo is warped until it is. The wall is "
                f"now seen face-on, and every {scale.px_per_mm:.1f} pixels are 1 mm. The grid lines are 10 mm apart.",
                image=lambda: visual.draw_rectified(scale.rectified, scale.px_per_mm, scale.reference_polygon),
                metrics=[("Scale", f"{scale.px_per_mm:.2f} px per mm"),
                         ("Smallest measurable width", f"{RESOLUTION_LIMIT_PX / scale.px_per_mm:.2f} mm"),
                         ("Marker side in the photo", f"{side_px:.0f} px")],
                details={"timed_with": "marker"},
            )
        elif scale.source == "coin":
            trace.add(
                "marker", "Find the coin",
                f"Found a round coin and used its {coin_mm:.0f} mm diameter as the scale. "
                "A coin gives no camera angle, so the photo cannot be straightened.",
                image=lambda: visual.draw_marker(img, np.array(scale.reference_polygon)),
                metrics=[("Scale", f"{scale.px_per_mm:.2f} px per mm")], status="warn",
            )
        else:
            trace.add(
                "marker", "Find the printed marker",
                "No marker found, so sizes can only be given in pixels, not millimetres.",
                image=lambda: visual.draw_marker(img, None), status="fail",
            )

    gray = cv2.cvtColor(scale.rectified, cv2.COLOR_BGR2GRAY)
    seg_impl = segmenter or ClassicalSegmenter()
    if isinstance(seg_impl, ClassicalSegmenter):
        seg = seg_impl.segment(gray, scale.exclusion_mask, scale.px_per_mm, trace=trace)
    else:
        seg = seg_impl.segment(gray, scale.exclusion_mask, scale.px_per_mm)

    t_measure = time.perf_counter()
    cracks = measure_all(seg.labels, seg.count, seg.response, seg.noise)
    rejected = {c.id: r for c in cracks if (r := _rejection(c, scale.px_per_mm))}
    kept = [c for c in cracks if c.id not in rejected]
    labels = seg.labels.copy()
    for i in rejected:
        labels[labels == i] = 0
    # Number cracks widest first, which is the order people care about.
    kept.sort(key=lambda c: c.width_max_px or 0.0, reverse=True)
    for new_id, c in enumerate(kept, start=1):
        c.id = new_id
    cracks = kept
    measure_ms = (time.perf_counter() - t_measure) * 1000
    mask = (labels > 0).astype(np.uint8) * 255
    analysis = Analysis(scale=scale, cracks=cracks, mask=mask, overlay=scale.rectified, quality=quality)

    if trace is not None:
        reasons = list(seg.candidate_reasons)
        if seg.candidate_to_crack is not None:
            for cand, crack_id in enumerate(seg.candidate_to_crack):
                if crack_id and crack_id in rejected:
                    reasons[cand] = rejected[crack_id]
        counts: dict[str, int] = {}
        for r in reasons[1:]:
            if r is not None:
                counts[r] = counts.get(r, 0) + 1
        total = len(reasons) - 1
        trace.add(
            "filter", "Keep only crack-shaped regions",
            (f"Of {total} candidates, {len(cracks)} {'is a crack' if len(cracks) == 1 else 'are cracks'} (blue). "
             "The rest are rejected, each for a stated reason (orange): specks, short marks, round stains, "
             "ruler-straight joints and edges, or shapes with no dark line across them."
             if total > len(cracks) else
             f"All {total} candidates are long, thin and uneven like a crack, so all are kept (blue). Specks, "
             "short marks, round stains and ruler-straight joints or edges would be rejected here, in orange."),
            image=lambda: visual.draw_filter(scale.rectified, seg.candidates, reasons),
            metrics=[("Candidates", str(total)), ("Cracks kept", str(len(cracks)))]
                    + [(f"Rejected: {k}", str(v)) for k, v in sorted(counts.items(), key=lambda kv: -kv[1])],
            duration_ms=seg.filter_ms,
            details={"rejected": counts},
        )
        f = min(1.0, visual.DISPLAY_SIDE / max(scale.rectified.shape[:2]))
        trace.add(
            "length", "Trace each crack's centre line",
            "Each crack is thinned to a one-pixel centre line and small side branches are trimmed off. "
            "Length is measured along that line, with diagonal steps weighted correctly.",
            image=lambda: visual.tag_cracks(visual.draw_centerlines(scale.rectified, cracks, analysis.px_per_mm), f, cracks,
                                            lambda c: f"#{c.id} {analysis.mm(c.length_px):.0f} mm" if analysis.px_per_mm else f"#{c.id} {c.length_px:.0f} px"),
            metrics=[(f"Crack {c.id} length", f"{analysis.mm(c.length_px):.0f} mm" if analysis.px_per_mm else f"{c.length_px:.0f} px") for c in cracks[:6]],
            details={"timed_with": "width"},
        )
        widest = cracks[0] if cracks else None
        profile = None
        if widest is not None and widest.widest_profile:
            profile = dict(widest.widest_profile)
            if analysis.px_per_mm:
                profile["width_mm"] = round(profile["width_px"] / analysis.px_per_mm, 3)
                profile["px_per_mm"] = analysis.px_per_mm
        unit = (lambda px: f"{px / analysis.px_per_mm:.2f} mm") if analysis.px_per_mm else (lambda px: f"{px:.1f} px")
        trace.add(
            "width", "Measure the width across the crack",
            "At hundreds of points along each centre line, the darkness is sampled straight across the crack. "
            "The width is where that dip is at least half its depth, to a quarter of a pixel. The ticks are those "
            "readings; the circle marks the widest point (95th percentile, so one bad reading cannot inflate it).",
            image=lambda: visual.tag_cracks(visual.draw_widths(scale.rectified, cracks), f, cracks,
                                            lambda c: f"#{c.id} {unit(c.width_max_px)}" if c.width_max_px else f"#{c.id}"),
            metrics=([("Width readings", str(sum(c.width_samples for c in cracks)))]
                     + ([("Widest crack, widest point", unit(widest.width_max_px)),
                         ("Widest crack, typical width", unit(widest.width_median_px))] if widest and widest.width_max_px else [])),
            duration_ms=round(measure_ms, 1),
            details={"profile": profile},
        )

    t_pattern = time.perf_counter()
    for c in cracks:
        p = classify(c.centerline, analysis.px_per_mm)
        if p:
            analysis.patterns[c.id] = p
    if trace is not None:
        pats = analysis.patterns
        first = pats.get(1)
        trace.add(
            "pattern", "Read the crack pattern",
            ("Engineers read direction as well as width. Directions are measured against the marker's edges. "
             + (f"The widest crack runs {first['pattern']}: {first['note']}" if first else "No crack to read.")),
            image=lambda: visual.draw_patterns(scale.rectified, cracks, pats),
            metrics=[(f"Crack {i}", f"{p['pattern']}, {min(p['angle_deg'], 180 - p['angle_deg']):.0f}° off horizontal") for i, p in list(pats.items())[:6]],
            duration_ms=round((time.perf_counter() - t_pattern) * 1000, 1),
        )

    analysis.overlay = render_overlay(analysis)
    return analysis


def render_overlay(a: Analysis) -> np.ndarray:
    base = a.scale.rectified
    out = (base.astype(np.float32) * 0.65).astype(np.uint8)
    h, w = out.shape[:2]
    thick = max(2, int(round(max(h, w) / 600)))
    font = max(0.5, max(h, w) / 1600)

    for c in a.cracks:
        width_mm = a.mm(c.width_max_px)
        color = NO_SCALE_COLOR if width_mm is None else CATEGORY_COLORS[width_category(width_mm)[0]]
        poly = np.array(c.polygon, np.int32).reshape(-1, 1, 2)
        fill = out.copy()
        cv2.fillPoly(fill, [poly], color)
        out = cv2.addWeighted(fill, 0.55, out, 0.45, 0)
        cv2.polylines(out, [poly], True, color, thick, cv2.LINE_AA)

        if width_mm is not None:
            label = f"#{c.id}  {width_mm:.1f} mm"
        elif c.width_max_px is not None:
            label = f"#{c.id}  {c.width_max_px:.0f} px"
        else:
            label = f"#{c.id}"
        x, y = (c.widest_point or [c.bbox[0], c.bbox[1]])
        org = (int(min(max(5, x + 12), w - 200)), int(min(max(30, y - 12), h - 10)))
        cv2.putText(out, label, org, cv2.FONT_HERSHEY_SIMPLEX, font, (0, 0, 0), thick + 3, cv2.LINE_AA)
        cv2.putText(out, label, org, cv2.FONT_HERSHEY_SIMPLEX, font, (255, 255, 255), thick, cv2.LINE_AA)
        if c.widest_point:
            cv2.circle(out, (int(x), int(y)), thick * 3, (255, 255, 255), thick, cv2.LINE_AA)

    if a.scale.reference_polygon:
        ref = np.array(a.scale.reference_polygon, np.int32).reshape(-1, 1, 2)
        cv2.polylines(out, [ref], True, (80, 220, 80), thick, cv2.LINE_AA)
    return out
