"""Crack geometry: length along the centreline and width across it.

Width is measured the way a metrologist would, not from the mask: at points
along the crack's skeleton we sample the darkness profile perpendicular to the
crack and take its full width at half maximum (FWHM), with sub-pixel
interpolation and a local baseline. That is robust to blur and to how loosely
the segmenter drew the mask.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np
from scipy.ndimage import map_coordinates
from skimage.morphology import skeletonize

MAX_SAMPLES_PER_CRACK = 400


@dataclass
class Crack:
    id: int
    length_px: float
    width_max_px: float | None  # 95th percentile of local widths
    width_median_px: float | None
    width_samples: int
    confidence: float
    polygon: list[list[float]]  # outline, image coords
    bbox: list[int]  # x, y, w, h
    widest_point: list[float] | None  # x, y


def skeleton_length(skel: np.ndarray) -> float:
    """Length of a 1-px skeleton from its chain code.

    Uses Kulpa's weights (0.948 per orthogonal step, 1.343 per diagonal step),
    which remove most of the bias plain 1/sqrt(2) counting has on oblique lines.
    """
    s = skel.astype(bool)
    ortho = np.count_nonzero(s[:, 1:] & s[:, :-1]) + np.count_nonzero(s[1:, :] & s[:-1, :])
    diag_a = s[1:, 1:] & s[:-1, :-1]
    diag_b = s[1:, :-1] & s[:-1, 1:]
    # Ignore a diagonal step when the same two pixels are already joined via an orthogonal corner.
    corner_a = (s[1:, :-1] | s[:-1, 1:])
    corner_b = (s[1:, 1:] | s[:-1, :-1])
    diag = np.count_nonzero(diag_a & ~corner_a) + np.count_nonzero(diag_b & ~corner_b)
    return float(0.948 * ortho + 1.343 * diag)


def _fwhm(profile: np.ndarray, ts: np.ndarray, core: float) -> tuple[float, float] | None:
    """Return (width, amplitude) of the dark peak at the profile centre, or None."""
    n = len(profile)
    tail = max(3, n // 6)
    baseline = float(np.median(np.concatenate([profile[:tail], profile[-tail:]])))
    centre = np.abs(ts) <= core
    if not centre.any():
        return None
    idx = np.flatnonzero(centre)
    p = idx[np.argmax(profile[idx])]
    amp = float(profile[p]) - baseline
    if amp <= 0:
        return None
    half = baseline + amp / 2

    left = p
    while left > 0 and profile[left] >= half:
        left -= 1
    right = p
    while right < n - 1 and profile[right] >= half:
        right += 1
    if profile[left] >= half or profile[right] >= half:
        return None  # never dropped below half: neighbour crack or profile too short

    def cross(i_out: int, i_in: int) -> float:
        a, b = profile[i_out], profile[i_in]
        f = (half - a) / (b - a) if b != a else 0.5
        return ts[i_out] + f * (ts[i_in] - ts[i_out])

    return cross(right, right - 1) - cross(left, left + 1), amp


def measure_crack(
    crack_id: int,
    component: np.ndarray,
    response: np.ndarray,
    origin: tuple[int, int],
    noise: float,
) -> Crack:
    """Measure one crack. ``component`` is its boolean mask cropped at ``origin``;
    ``response`` is the full-image darkness map."""
    ox, oy = origin
    comp_u8 = component.astype(np.uint8)
    skel = skeletonize(component)
    length = skeleton_length(skel)
    dist = cv2.distanceTransform(comp_u8, cv2.DIST_L2, 5)

    sy, sx = np.nonzero(skel)
    order = np.arange(len(sx))
    step = max(1, len(order) // MAX_SAMPLES_PER_CRACK)
    sample_idx = order[::step]

    widths, amps, where = [], [], []
    for k in sample_idx:
        x, y = sx[k], sy[k]
        d = float(dist[y, x])
        r = max(4.0, 2.0 * d)
        near = (np.abs(sx - x) <= r) & (np.abs(sy - y) <= r)
        if np.count_nonzero(near) < 3:
            continue
        pts = np.column_stack([sx[near], sy[near]]).astype(np.float64)
        pts -= pts.mean(axis=0)
        _, vecs = np.linalg.eigh(pts.T @ pts)
        tangent = vecs[:, -1]
        normal = np.array([-tangent[1], tangent[0]])

        half_len = max(6.0, 3.0 * d + 6.0)
        ts = np.arange(-half_len, half_len + 0.25, 0.25)
        gx = ox + x + ts * normal[0]
        gy = oy + y + ts * normal[1]
        profile = map_coordinates(response, [gy, gx], order=1, mode="nearest")
        res = _fwhm(profile, ts, core=d + 2.0)
        if res is None:
            continue
        width, amp = res
        if amp < 3.0 * noise or width <= 0 or width > 2 * half_len:
            continue
        widths.append(width)
        amps.append(amp)
        where.append((ox + x, oy + y))

    contours, _ = cv2.findContours(comp_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    contour = max(contours, key=cv2.contourArea)
    approx = cv2.approxPolyDP(contour, 1.0, True).reshape(-1, 2)
    if len(approx) > 600:
        approx = approx[:: int(np.ceil(len(approx) / 600))]
    polygon = [[float(px + ox), float(py + oy)] for px, py in approx]
    bx, by, bw, bh = cv2.boundingRect(contour)

    valid_frac = len(widths) / max(1, len(sample_idx))
    if widths:
        w = np.asarray(widths)
        p95 = float(np.percentile(w, 95))
        widest = where[int(np.argmin(np.abs(w - p95)))]
        snr = float(np.median(amps)) / max(noise, 1e-3)
        confidence = round(0.5 * valid_frac + 0.5 * min(1.0, snr / 15.0), 2)
        return Crack(
            id=crack_id, length_px=length, width_max_px=p95, width_median_px=float(np.median(w)),
            width_samples=len(widths), confidence=confidence, polygon=polygon,
            bbox=[bx + ox, by + oy, bw, bh], widest_point=[float(widest[0]), float(widest[1])],
        )
    return Crack(
        id=crack_id, length_px=length, width_max_px=None, width_median_px=None, width_samples=0,
        confidence=round(0.2 * valid_frac, 2), polygon=polygon, bbox=[bx + ox, by + oy, bw, bh],
        widest_point=None,
    )


def measure_all(labels: np.ndarray, count: int, response: np.ndarray, noise: float) -> list[Crack]:
    cracks = []
    for i in range(1, count + 1):
        ys, xs = np.nonzero(labels == i)
        if len(xs) == 0:
            continue
        pad = 2
        x0, y0 = max(0, xs.min() - pad), max(0, ys.min() - pad)
        x1, y1 = min(labels.shape[1], xs.max() + pad + 1), min(labels.shape[0], ys.max() + pad + 1)
        comp = labels[y0:y1, x0:x1] == i
        cracks.append(measure_crack(i, comp, response, (x0, y0), noise))
    return cracks
