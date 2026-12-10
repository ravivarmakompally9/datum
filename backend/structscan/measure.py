"""Crack geometry: length along the centreline and width across it.

Width is measured the way a metrologist would, not from the mask: at points
along the crack's skeleton we sample the darkness profile perpendicular to the
crack and take its full width at half maximum (FWHM), with sub-pixel
interpolation and a local baseline. That is robust to blur and to how loosely
the segmenter drew the mask.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np
from scipy.ndimage import binary_fill_holes, map_coordinates
from skimage.morphology import skeletonize

MAX_SAMPLES_PER_CRACK = 150  # enough for a stable median and 95th percentile; each reading is costly on thick cracks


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
    # Kept for the step-by-step view and the crack pattern; they do not affect the numbers above.
    centerline: np.ndarray = field(default_factory=lambda: np.zeros((0, 2)))  # (N, 2) x, y image coords
    samples: list[tuple[float, float, float, float, float]] = field(default_factory=list)  # x, y, width_px, nx, ny
    widest_profile: dict | None = None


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


_OFFSETS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def prune_spurs(skel: np.ndarray, max_spur_px: float, rounds: int = 3) -> np.ndarray:
    """Remove short side branches (spurs) that ragged crack edges add to a skeleton.

    A spur is a path from an endpoint to a junction shorter than ``max_spur_px``.
    Paths that end at another endpoint (the crack itself) are never removed.
    """
    s = skel.astype(bool).copy()
    h, w = s.shape
    for _ in range(rounds):
        padded = np.pad(s, 1).astype(np.uint8)
        nb = sum(padded[1 + dy:h + 1 + dy, 1 + dx:w + 1 + dx] for dy, dx in _OFFSETS)
        nb = np.where(s, nb, 0)
        removed = False
        for ey, ex in zip(*np.nonzero(nb == 1)):
            path, prev, cur = [], None, (ey, ex)
            while True:
                path.append(cur)
                if len(path) > max_spur_px:
                    break
                nxt = [(cur[0] + dy, cur[1] + dx) for dy, dx in _OFFSETS
                       if 0 <= cur[0] + dy < h and 0 <= cur[1] + dx < w
                       and s[cur[0] + dy, cur[1] + dx] and (cur[0] + dy, cur[1] + dx) != prev
                       and (cur[0] + dy, cur[1] + dx) not in path]
                if not nxt:
                    path = []  # reached another endpoint: this is the crack, not a spur
                    break
                if any(nb[p] >= 3 for p in nxt) or len(nxt) > 1:
                    if len(path) <= max_spur_px:
                        for p in path:
                            s[p] = False
                        removed = True
                    break
                prev, cur = cur, nxt[0]
        if not removed:
            break
    return s


def _fwhm(profile: np.ndarray, ts: np.ndarray, core: float) -> tuple[float, float] | None:
    """Return (width, amplitude) of the dark peak at the profile centre, or None."""
    res = _fwhm_detail(profile, ts, core)
    return None if res is None else (res["width"], res["amp"])


def _fwhm_detail(profile: np.ndarray, ts: np.ndarray, core: float) -> dict | None:
    """Full-width-at-half-maximum of the dark peak at the profile centre, with the
    baseline, half level and the two crossing points (for drawing the measurement)."""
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

    lt, rt = cross(left, left + 1), cross(right, right - 1)
    return {"width": rt - lt, "amp": amp, "baseline": baseline, "half": half, "left": lt, "right": rt}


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
    dist = cv2.distanceTransform(comp_u8, cv2.DIST_L2, 5)
    # Trace the centreline on a cleaned mask: holes create loops and ragged
    # edges create branches, both of which inflate length.
    shape = binary_fill_holes(component).astype(np.uint8) * 255
    typical_half_width = float(np.median(dist[dist > 0])) if np.any(dist > 0) else 0.0
    if typical_half_width >= 3:
        k = int(min(9, 2 * int(typical_half_width) - 1)) | 1
        shape = cv2.medianBlur(shape, k)
    skel = skeletonize(shape > 0)
    if not skel.any():
        skel = skeletonize(component)
    if skel.any():
        # Ragged edges grow side branches about as long as the crack's half-width.
        half_width = float(np.percentile(dist[skel], 90))
        skel = prune_spurs(skel, max_spur_px=max(4.0, 2.0 * half_width))
    length = skeleton_length(skel)

    sy, sx = np.nonzero(skel)
    order = np.arange(len(sx))
    step = max(1, len(order) // MAX_SAMPLES_PER_CRACK)
    sample_idx = order[::step]

    widths, amps, where, normals, profiles = [], [], [], [], []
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
        detail = _fwhm_detail(profile, ts, core=d + 2.0)
        if detail is None:
            continue
        width, amp = detail["width"], detail["amp"]
        if amp < 3.0 * noise or width <= 0 or width > 2 * half_len:
            continue
        widths.append(width)
        amps.append(amp)
        where.append((ox + x, oy + y))
        normals.append((float(normal[0]), float(normal[1])))
        profiles.append((ts, profile, detail))

    contours, _ = cv2.findContours(comp_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    contour = max(contours, key=cv2.contourArea)
    approx = cv2.approxPolyDP(contour, 1.0, True).reshape(-1, 2)
    if len(approx) > 600:
        approx = approx[:: int(np.ceil(len(approx) / 600))]
    polygon = [[float(px + ox), float(py + oy)] for px, py in approx]
    bx, by, bw, bh = cv2.boundingRect(contour)

    centerline = np.column_stack([sx + ox, sy + oy]).astype(np.float64)
    samples = [(float(px), float(py), float(wd), n[0], n[1]) for (px, py), wd, n in zip(where, widths, normals)]

    valid_frac = len(widths) / max(1, len(sample_idx))
    if widths:
        w = np.asarray(widths)
        p95 = float(np.percentile(w, 95))
        k_widest = int(np.argmin(np.abs(w - p95)))
        widest = where[k_widest]
        ts_w, prof_w, det_w = profiles[k_widest]
        widest_profile = {
            "t_px": [round(float(t), 2) for t in ts_w], "darkness": [round(float(v), 2) for v in prof_w],
            "baseline": round(det_w["baseline"], 2), "half": round(det_w["half"], 2),
            "left_px": round(det_w["left"], 3), "right_px": round(det_w["right"], 3),
            "width_px": round(det_w["width"], 3), "normal": list(normals[k_widest]),
            "at": [float(widest[0]), float(widest[1])],
        }
        snr = float(np.median(amps)) / max(noise, 1e-3)
        confidence = round(0.5 * valid_frac + 0.5 * min(1.0, snr / 15.0), 2)
        return Crack(
            id=crack_id, length_px=length, width_max_px=p95, width_median_px=float(np.median(w)),
            width_samples=len(widths), confidence=confidence, polygon=polygon,
            bbox=[bx + ox, by + oy, bw, bh], widest_point=[float(widest[0]), float(widest[1])],
            centerline=centerline, samples=samples, widest_profile=widest_profile,
        )
    return Crack(
        id=crack_id, length_px=length, width_max_px=None, width_median_px=None, width_samples=0,
        confidence=round(0.2 * valid_frac, 2), polygon=polygon, bbox=[bx + ox, by + oy, bw, bh],
        widest_point=None, centerline=centerline,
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
