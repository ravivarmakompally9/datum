"""Crack segmentation.

Segmenters are pluggable. ``ClassicalSegmenter`` needs no model weights and is
the default: a crack is a thin, elongated region darker than the wall around
it. A learned segmenter (a crack U-Net trained on Crack500/DeepCrack, or SAM
prompted with "crack") can replace it later by implementing ``Segmenter``.

Every segmenter also returns a ``response`` image (how much darker each pixel
is than its local background). Width measurement reads intensity profiles
from it, so measurement accuracy does not depend on how tight the mask is.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

import time

import cv2
import numpy as np
from skimage.filters import apply_hysteresis_threshold

from . import visual


@dataclass
class Segmentation:
    labels: np.ndarray  # int32, 0 = background, 1..n = crack id
    count: int
    response: np.ndarray  # float32 local darkness
    noise: float  # robust noise level of ``response``
    threshold: float
    # Kept for the step-by-step view; they do not affect measurement.
    low_threshold: float = 0.0
    kernel_px: int = 0
    candidates: np.ndarray | None = None  # int32 labels of every region that passed the threshold
    candidate_reasons: list[str | None] = field(default_factory=list)  # None = kept; index = candidate label
    candidate_to_crack: np.ndarray | None = None  # candidate label -> crack id (0 = rejected)
    filter_ms: float = 0.0


class Segmenter(Protocol):
    def segment(
        self, gray: np.ndarray, exclusion: np.ndarray, px_per_mm: float | None
    ) -> Segmentation: ...


def local_darkness(gray: np.ndarray, kernel_px: int) -> np.ndarray:
    """Background minus image: positive where a pixel is darker than its surroundings.

    The background is a morphological closing, which erases dark features
    narrower than the kernel while keeping bright regions their true size.
    """
    smooth = cv2.GaussianBlur(gray, (0, 0), 0.8).astype(np.float32)
    k = max(3, kernel_px | 1)
    # OpenCV's rectangular morphology is separable and fast even for large
    # kernels; staying at full resolution avoids bright halos around paper/marker.
    background = cv2.morphologyEx(smooth, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (k, k)))
    return background - smooth


class ClassicalSegmenter:
    def __init__(
        self,
        max_crack_width_mm: float = 25.0,
        min_length_mm: float = 8.0,
        min_elongation: float = 4.0,
    ):
        self.max_crack_width_mm = max_crack_width_mm
        self.min_length_mm = min_length_mm
        self.min_elongation = min_elongation

    def segment(self, gray: np.ndarray, exclusion: np.ndarray, px_per_mm: float | None, trace=None) -> Segmentation:
        h, w = gray.shape
        if px_per_mm:
            kernel = int(2.5 * self.max_crack_width_mm * px_per_mm) | 1
            min_len_px = self.min_length_mm * px_per_mm
        else:
            kernel = (max(h, w) // 25) | 1
            min_len_px = max(h, w) / 30
        kernel = int(np.clip(kernel, 15, max(h, w) // 3 | 1))

        valid = exclusion == 0
        # The marker's white paper (and the border filled in by straightening) is far brighter
        # than the wall. Left in, the closing would spread that brightness onto the wall beside
        # it and make a thin strip there look dark. Treat excluded pixels as plain wall instead.
        if valid.any() and not valid.all():
            gray = gray.copy()
            gray[~valid] = np.uint8(np.median(gray[valid]))
        response = local_darkness(gray, kernel)
        # Every 4th pixel gives the same median and spread without full-size copies of the image.
        values = (response[valid] if valid.any() else response.ravel())[::4]
        med = float(np.median(values))
        noise = float(1.4826 * np.median(np.abs(values - med))) + 1e-3
        high = max(med + 6.0 * noise, 10.0)
        low = max(med + 3.0 * noise, 5.0)

        if trace is not None:
            window = f"{kernel / px_per_mm:.0f} mm" if px_per_mm else f"{kernel} px"
            trace.add(
                "darkness", "Map what is darker than the wall around it",
                f"Each pixel is compared with the wall within a {window} window. Bright means darker than "
                "its surroundings, which is what a crack looks like. Shadows and paint changes wider than "
                "the window cancel out.",
                image=lambda: visual.draw_darkness(response, exclusion, high),
                metrics=[("Comparison window", window), ("Wall texture noise", f"{noise:.1f} grey levels"),
                         ("Strong-crack level", f"{high:.1f}"), ("Weak-crack level", f"{low:.1f}")],
            )

        mask = apply_hysteresis_threshold(response, low, high) & valid
        mask = cv2.morphologyEx(mask.astype(np.uint8) * 255, cv2.MORPH_CLOSE,
                                cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

        n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
        if trace is not None:
            share = 100.0 * np.count_nonzero(mask) / max(1, np.count_nonzero(valid))
            trace.add(
                "candidates", "Pick candidate crack pixels",
                f"Pixels clearly darker than the wall's own texture (6 times its noise) start a candidate. "
                f"Neighbours that are at least 3 times the noise join it, so a crack stays in one piece "
                f"where it fades. That gives {n - 1} candidate regions.",
                image=lambda: visual.draw_candidates(labels, exclusion),
                metrics=[("Candidate regions", str(n - 1)), ("Share of the wall", f"{share:.2f}%")],
            )

        t_filter = time.perf_counter()
        v8 = valid.astype(np.uint8)
        edge = valid & ~cv2.erode(v8, np.ones((5, 5), np.uint8), borderType=cv2.BORDER_CONSTANT, borderValue=0).astype(bool)
        edge_px = np.bincount(labels[edge], minlength=n)  # how much of the photo's outer edge each region runs along
        edge_total = max(1, int(np.count_nonzero(edge)))
        keep = np.zeros(n, np.int32)
        reasons: list[str | None] = ["background"] + [None] * (n - 1)
        next_id = 0
        for i in range(1, n):
            area = stats[i, cv2.CC_STAT_AREA]
            if area < 15:
                reasons[i] = "speck"
                continue
            x, y = stats[i, cv2.CC_STAT_LEFT], stats[i, cv2.CC_STAT_TOP]
            bw, bh = stats[i, cv2.CC_STAT_WIDTH], stats[i, cv2.CC_STAT_HEIGHT]
            if 1.5 * max(bw, bh) < min_len_px:  # cheap pre-filter; wiggly cracks are longer than their box
                reasons[i] = "too short"
                continue
            if bw > 0.5 * w and bh > 0.5 * h and edge_px[i] > 0.4 * edge_total:
                # Spans the photo and runs along much of its outer edge: the dark surround of a sheet of
                # paper or a frame around the view. Cracks that cross the photo touch its edge only where
                # they leave it (about 5% on DeepCrack). Measuring such a region is also very slow.
                reasons[i] = "background or object edge, not a crack"
                continue
            ys, xs = np.nonzero(labels[y:y + bh, x:x + bw] == i)
            pts = np.column_stack([xs, ys]).astype(np.float32)
            (_, _), (rw, rh), _ = cv2.minAreaRect(pts)
            long_side = max(rw, rh, 1.0)
            elongation = long_side * long_side / area
            if long_side < min_len_px:
                reasons[i] = "too short"
                continue
            if elongation < self.min_elongation:
                reasons[i] = "blob or stain, not line-shaped"
                continue
            next_id += 1
            keep[i] = next_id
        candidates = labels
        labels = keep[labels]

        return Segmentation(
            labels=labels, count=next_id, response=response, noise=noise, threshold=high,
            low_threshold=low, kernel_px=kernel, candidates=candidates, candidate_reasons=reasons,
            candidate_to_crack=keep, filter_ms=round((time.perf_counter() - t_filter) * 1000, 1),
        )
