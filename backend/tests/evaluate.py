"""Match detected cracks to ground truth and compute errors in millimetres."""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from structscan import Analysis

from .synth import Scene


@dataclass
class Match:
    true_width_mm: float
    measured_width_mm: float | None
    true_length_mm: float
    measured_length_mm: float | None

    @property
    def width_error_mm(self) -> float | None:
        if self.measured_width_mm is None:
            return None
        return self.measured_width_mm - self.true_width_mm

    @property
    def length_error_pct(self) -> float | None:
        if self.measured_length_mm is None:
            return None
        return 100 * (self.measured_length_mm - self.true_length_mm) / self.true_length_mm


def match(scene: Scene, a: Analysis) -> list[Match]:
    H = a.scale.homography if a.scale.homography is not None else np.eye(3)
    full = H @ scene.tilt_h
    out = []
    for t in scene.truth:
        p = cv2.perspectiveTransform(np.float32([[t.centroid]]), full)[0, 0]
        best, best_d = None, np.inf
        for c in a.cracks:
            x, y, w, h = c.bbox
            d = np.hypot(x + w / 2 - p[0], y + h / 2 - p[1])
            if d < best_d:
                best, best_d = c, d
        if best is None or best_d > 0.5 * max(best.bbox[2], best.bbox[3]) + 20:
            out.append(Match(t.width_mm, None, t.length_mm, None))
            continue
        out.append(Match(
            t.width_mm,
            a.mm(best.width_median_px),
            t.length_mm,
            a.mm(best.length_px),
        ))
    return out
