"""Synthetic wall photos with cracks of exactly known width, for accuracy tests.

Each crack is a smooth random path rendered with anti-aliased edges (4x
supersampling), so its true width is known to sub-pixel precision. The scene
contains a printed ArUco marker of known size, concrete-like texture, uneven
lighting, blur and sensor noise. ``tilt`` re-photographs the wall at an angle.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

SS = 4  # supersampling factor for crack rendering


@dataclass
class TruthCrack:
    width_mm: float
    length_mm: float
    centroid: tuple[float, float]  # flat-wall pixel coords


@dataclass
class Scene:
    image: np.ndarray
    truth: list[TruthCrack]
    px_per_mm: float
    tilt_h: np.ndarray  # flat wall -> photo homography (identity if no tilt)


def _wall(w: int, h: int, rng: np.random.Generator) -> np.ndarray:
    base = np.full((h, w), 172.0, np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    base += 18 * (xx / w - 0.5) - 10 * (yy / h - 0.5)  # uneven lighting
    texture = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 3) * 25
    base += texture
    return base


def _path(cell_w: int, cell_h: int, length_px: float, rng: np.random.Generator) -> np.ndarray:
    angle = rng.uniform(-0.6, 0.6)
    pts = [np.array([0.0, 0.0])]
    step = 4.0
    for _ in range(int(length_px / step)):
        angle += rng.normal(0, 0.08)
        angle = float(np.clip(angle, -0.9, 0.9))
        pts.append(pts[-1] + step * np.array([np.cos(angle), np.sin(angle)]))
    pts = np.array(pts)
    pts -= pts.mean(axis=0)
    pts += [cell_w / 2, cell_h / 2]
    return pts


def _render_crack(cell: np.ndarray, pts: np.ndarray, width_px: float, darkness: float) -> float:
    h, w = cell.shape
    big = np.full((h * SS, w * SS), 255, np.uint8)
    cv2.polylines(big, [(pts * SS).round().astype(np.int32).reshape(-1, 1, 2)], False, 0, 1, cv2.LINE_8)
    dist = cv2.distanceTransform(big, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    inside = (dist <= width_px * SS / 2).astype(np.float32)
    coverage = cv2.resize(inside, (w, h), interpolation=cv2.INTER_AREA)
    cell[:] = cell * (1 - coverage) + (cell - darkness) * coverage
    return float(np.sum(np.linalg.norm(np.diff(pts, axis=0), axis=1)))


def make_scene(
    widths_mm: list[float],
    px_per_mm: float = 8.0,
    marker_mm: float = 50.0,
    crack_length_mm: float = 60.0,
    blur_sigma: float = 0.8,
    noise_sigma: float = 3.0,
    darkness: float = 90.0,
    with_marker: bool = True,
    tilt: float = 0.0,
    seed: int = 0,
    layout_seed: int | None = None,
) -> Scene:
    """``layout_seed`` fixes the wall texture and crack paths while ``seed`` varies the sensor noise:
    the same wall re-photographed, e.g. one crack widening month by month."""
    rng = np.random.default_rng(seed)
    layout = rng if layout_seed is None else np.random.default_rng(layout_seed)
    cell = int(crack_length_mm * px_per_mm * 1.4)
    cols = 3
    rows = int(np.ceil((len(widths_mm) + 1) / cols))
    W, H = cols * cell, rows * cell
    img = _wall(W, H, layout)

    truth = []
    slots = [(r, c) for r in range(rows) for c in range(cols)][1:]  # slot 0 holds the marker
    for wmm, (r, c) in zip(widths_mm, slots):
        pts = _path(cell, cell, crack_length_mm * px_per_mm, layout)
        sub = img[r * cell:(r + 1) * cell, c * cell:(c + 1) * cell]
        length_px = _render_crack(sub, pts, wmm * px_per_mm, darkness)
        cx, cy = pts.mean(axis=0)
        truth.append(TruthCrack(wmm, length_px / px_per_mm, (c * cell + cx, r * cell + cy)))

    if with_marker:
        side = int(round(marker_mm * px_per_mm))
        dictionary = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
        marker = cv2.aruco.generateImageMarker(dictionary, 0, side).astype(np.float32)
        quiet = side // 4
        x0 = y0 = (cell - side) // 2
        img[y0 - quiet:y0 + side + quiet, x0 - quiet:x0 + side + quiet] = 235
        img[y0:y0 + side, x0:x0 + side] = 20 + marker * (215 / 255)

    img = cv2.GaussianBlur(img, (0, 0), blur_sigma) if blur_sigma > 0 else img
    img += rng.normal(0, noise_sigma, img.shape).astype(np.float32)
    img = np.clip(img, 0, 255).astype(np.uint8)
    bgr = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)

    tilt_h = np.eye(3)
    if tilt:
        # Photograph the wall at an angle: the top edge recedes.
        d = tilt * W
        src = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
        dst = np.float32([[d, d * 0.4], [W - d, d * 0.2], [W, H], [0, H]])
        tilt_h = cv2.getPerspectiveTransform(src, dst)
        bgr = cv2.warpPerspective(bgr, tilt_h, (W, H), flags=cv2.INTER_LINEAR,
                                  borderMode=cv2.BORDER_CONSTANT, borderValue=(172, 172, 172))
    return Scene(bgr, truth, px_per_mm, tilt_h)
