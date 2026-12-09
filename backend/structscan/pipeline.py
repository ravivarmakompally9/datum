"""End-to-end analysis of one photo: scale -> rectify -> segment -> measure -> render."""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .measure import Crack, measure_all
from .risk import width_category
from .scale import DEFAULT_COIN_MM, DEFAULT_MARKER_MM, ScaleResult, estimate_scale
from .segment import ClassicalSegmenter, Segmenter

MAX_INPUT_SIDE = 4000
MIN_WIDTH_SAMPLES = 5  # a real crack yields a dark profile along its length; edges and steps do not
RESOLUTION_LIMIT_PX = 4.0  # below ~4 px, measured width is dominated by lens blur and pixel size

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

    @property
    def px_per_mm(self) -> float | None:
        return self.scale.px_per_mm

    @property
    def resolution_limit_mm(self) -> float | None:
        """Smallest width this photo can measure reliably."""
        if not self.px_per_mm:
            return None
        return round(RESOLUTION_LIMIT_PX / self.px_per_mm, 2)

    def below_resolution(self, c: Crack) -> bool:
        return c.width_max_px is not None and c.width_max_px < RESOLUTION_LIMIT_PX

    def mm(self, px: float | None) -> float | None:
        if px is None or not self.px_per_mm:
            return None
        return round(px / self.px_per_mm, 2)


def load_image(data: bytes) -> np.ndarray:
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not read the image. Upload a JPEG or PNG photo.")
    h, w = img.shape[:2]
    if max(h, w) > MAX_INPUT_SIDE:
        f = MAX_INPUT_SIDE / max(h, w)
        img = cv2.resize(img, (int(w * f), int(h * f)), interpolation=cv2.INTER_AREA)
    return img


def analyze(
    img: np.ndarray,
    marker_mm: float = DEFAULT_MARKER_MM,
    coin_mm: float = DEFAULT_COIN_MM,
    scale_mode: str = "auto",
    segmenter: Segmenter | None = None,
) -> Analysis:
    scale = estimate_scale(img, marker_mm, coin_mm, scale_mode)
    gray = cv2.cvtColor(scale.rectified, cv2.COLOR_BGR2GRAY)
    seg = (segmenter or ClassicalSegmenter()).segment(gray, scale.exclusion_mask, scale.px_per_mm)
    cracks = measure_all(seg.labels, seg.count, seg.response, seg.noise)
    kept = [c for c in cracks if c.width_samples >= MIN_WIDTH_SAMPLES]
    dropped = {c.id for c in cracks} - {c.id for c in kept}
    labels = seg.labels.copy()
    for i in dropped:
        labels[labels == i] = 0
    # Number cracks widest first, which is the order people care about.
    kept.sort(key=lambda c: c.width_max_px or 0.0, reverse=True)
    for new_id, c in enumerate(kept, start=1):
        c.id = new_id
    cracks = kept
    mask = (labels > 0).astype(np.uint8) * 255
    analysis = Analysis(scale=scale, cracks=cracks, mask=mask, overlay=scale.rectified)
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
