"""Crack pattern: which way a crack runs.

Engineers read direction as well as width. This is information for the
engineer, not a risk rule: it never changes the risk level.

Directions are measured against the marker's edges (the straightened image),
so the marker must be taped level for "vertical" to mean vertical.
"""

from __future__ import annotations

import numpy as np

NEAR_DEG = 20.0
LOCAL_SCALE_MM = 5.0

NOTES = {
    "vertical": "Vertical cracks often come from shrinkage or temperature movement. Usually minor while thin and not widening.",
    "horizontal": "Horizontal cracks can come from sideways pressure on a wall or from bending. Show them to an engineer if they widen.",
    "diagonal": "Diagonal cracks, especially from the corners of doors and windows, are often linked to uneven settlement. Mention this to the engineer.",
    "stepped": "Stepped cracks follow the mortar joints and are typical of foundation settlement. Mention this to the engineer.",
}


def _axis_angle(pts: np.ndarray) -> float:
    """Direction of the main axis in degrees: 0 = horizontal, 90 = vertical (image y points down)."""
    c = pts - pts.mean(axis=0)
    _, vecs = np.linalg.eigh(c.T @ c)
    dx, dy = vecs[:, -1]
    return float(np.degrees(np.arctan2(-dy, dx)) % 180.0)


def _from_horizontal(angle: float) -> float:
    return min(angle, 180.0 - angle)


def classify(centerline: np.ndarray, px_per_mm: float | None) -> dict | None:
    """``centerline``: (N, 2) x, y points. Returns pattern, angle and the local direction mix."""
    if len(centerline) < 8:
        return None
    pts = centerline.astype(np.float64)
    angle = _axis_angle(pts)
    off = _from_horizontal(angle)  # 0 horizontal .. 90 vertical

    radius = (LOCAL_SCALE_MM * px_per_mm) if px_per_mm else 15.0
    radius = max(radius, 6.0)
    idx = np.linspace(0, len(pts) - 1, min(200, len(pts))).astype(int)
    horiz = vert = total = 0
    for i in idx:
        near = np.linalg.norm(pts - pts[i], axis=1) <= radius
        if np.count_nonzero(near) < 5:
            continue
        local = _from_horizontal(_axis_angle(pts[near]))
        total += 1
        horiz += local <= NEAR_DEG
        vert += local >= 90 - NEAR_DEG
    fh = horiz / total if total else 0.0
    fv = vert / total if total else 0.0

    if NEAR_DEG < off < 90 - NEAR_DEG and fh >= 0.3 and fv >= 0.2:
        pattern = "stepped"
    elif off >= 90 - NEAR_DEG:
        pattern = "vertical"
    elif off <= NEAR_DEG:
        pattern = "horizontal"
    else:
        pattern = "diagonal"
    return {"pattern": pattern, "angle_deg": round(angle, 1), "horizontal_share": round(fh, 2),
            "vertical_share": round(fv, 2), "note": NOTES[pattern]}
