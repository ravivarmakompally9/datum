"""Photo quality check: is this photo good enough to measure?

It warns and never blocks. The thresholds are starting values, not yet tuned
on many real phones, so the raw numbers are always reported next to the verdict.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

ANALYSIS_SIDE = 1600  # sharpness depends on scale, so judge every photo at the same size
TILES = (8, 6)
SHARP_OK = 80.0  # variance of the Laplacian of the most detailed tiles, at <= ANALYSIS_SIDE
SHARP_POOR = 25.0


@dataclass
class Quality:
    sharpness: float  # median tile sharpness
    brightness: float  # 0-255 mean
    contrast: float  # 0-255 std
    dark_clip_pct: float
    bright_clip_pct: float
    tile_sharpness: np.ndarray  # TILES[1] x TILES[0]
    issues: list[tuple[str, str]] = field(default_factory=list)  # (code, message)

    @property
    def verdict(self) -> str:
        return "warn" if self.issues else "ok"


def assess_quality(img: np.ndarray) -> Quality:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    f = min(1.0, ANALYSIS_SIDE / max(h, w))  # never upscale: that would blur the photo itself
    small = cv2.resize(gray, (max(1, int(w * f)), max(1, int(h * f))), interpolation=cv2.INTER_AREA) if f < 1 else gray
    lap = cv2.Laplacian(small, cv2.CV_32F)

    cols, rows = TILES
    sh, sw = small.shape
    tiles = np.zeros((rows, cols), np.float32)
    for r in range(rows):
        for c in range(cols):
            tile = lap[r * sh // rows:(r + 1) * sh // rows, c * sw // cols:(c + 1) * sw // cols]
            tiles[r, c] = float(tile.var()) if tile.size else 0.0
    # Plain wall has no fine detail even when perfectly focused, so judge focus by the
    # most detailed tiles (the marker and the crack), not by the average tile.
    sharpness = float(np.percentile(tiles, 90))

    brightness = float(small.mean())
    contrast = float(small.std())
    dark = float(np.mean(small <= 8) * 100)
    bright = float(np.mean(small >= 247) * 100)

    issues: list[tuple[str, str]] = []
    if sharpness < SHARP_POOR:
        issues.append(("PHOTO_BLURRY", "The photo looks blurry. Hold the phone still and tap the crack to focus."))
    elif sharpness < SHARP_OK:
        issues.append(("PHOTO_SOFT", "The photo is a little soft. A sharper photo gives a more exact width."))
    if brightness < 55 or dark > 25:
        issues.append(("PHOTO_DARK", "The photo is dark. Turn on a light or use the phone's flash."))
    if brightness > 215 or bright > 8:
        issues.append(("PHOTO_GLARE", "Part of the photo is washed out. Avoid direct sun or flash glare on the wall."))
    if contrast < 12:
        issues.append(("PHOTO_FLAT", "The photo has very little contrast, so faint cracks may be missed."))

    return Quality(sharpness, brightness, contrast, dark, bright, tiles, issues)
