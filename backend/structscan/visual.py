"""Pictures for the step-by-step view. Drawing only: nothing here is measured.

Every picture is drawn at display size (longest side DISPLAY_SIDE) so lines and
labels stay crisp, and thin cracks are max-pooled so they survive downscaling.
"""

from __future__ import annotations

import math
import weakref

import cv2
import numpy as np
from scipy.ndimage import find_objects

DISPLAY_SIDE = 1600

# BGR
SURVEY = (168, 80, 35)
CRACK = (240, 175, 120)
REJECT = (40, 110, 235)
SPECK = (120, 120, 120)
OK = (74, 125, 47)
WARN = (0, 150, 210)
BAD = (45, 39, 193)
WHITE = (255, 255, 255)
VIRIDIS = cv2.applyColorMap(np.arange(256, dtype=np.uint8).reshape(-1, 1), cv2.COLORMAP_VIRIDIS)[:, 0]  # 256 BGR colours
PATTERN_COLORS = {"vertical": (160, 200, 60), "horizontal": (220, 120, 170), "diagonal": (40, 170, 245), "stepped": (60, 60, 230)}


# Display-size copies of the photos being drawn on, so the five pictures drawn on the straightened
# photo shrink it once. Keyed by id() with a weak reference to the original, so an entry can never
# be mistaken for a later photo that happens to reuse the same memory.
_shrunk: dict[int, tuple[weakref.ref, np.ndarray]] = {}


def _display_copy(img: np.ndarray) -> np.ndarray:
    hit = _shrunk.get(id(img))
    if hit is not None and hit[0]() is img:
        return hit[1]
    for k in [k for k, (ref, _) in _shrunk.items() if ref() is None]:
        del _shrunk[k]
    h, w = img.shape[:2]
    f = min(1.0, DISPLAY_SIDE / max(h, w))
    out = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR) if img.ndim == 2 else img
    out = cv2.resize(out, (round(w * f), round(h * f)), interpolation=cv2.INTER_AREA) if f < 1 else out.copy()
    out.flags.writeable = False
    _shrunk[id(img)] = (weakref.ref(img), out)
    return out


class Canvas:
    def __init__(self, img: np.ndarray, dim: float = 1.0):
        h, w = img.shape[:2]
        self.f = min(1.0, DISPLAY_SIDE / max(h, w))
        base = _display_copy(img)
        self.img = cv2.convertScaleAbs(base, alpha=dim) if dim < 1 else base.copy()
        self.t = max(2, round(max(self.img.shape[:2]) / 550))

    def p(self, x: float, y: float) -> tuple[int, int]:
        return int(round(x * self.f)), int(round(y * self.f))

    def text(self, label: str, x: float, y: float, color=WHITE, scale: float = 1.0) -> None:
        """Label at image coords (x, y), kept inside the picture, with a dark outline."""
        fs = max(0.62, max(self.img.shape[:2]) / 1300) * scale
        th = max(1, self.t - 1)
        (tw, tht), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_DUPLEX, fs, th)
        px, py = self.p(x, y)
        h, w = self.img.shape[:2]
        px = int(min(max(4, px), w - tw - 4))
        py = int(min(max(tht + 4, py), h - 6))
        cv2.putText(self.img, label, (px, py), cv2.FONT_HERSHEY_DUPLEX, fs, (20, 20, 20), th + 3, cv2.LINE_AA)
        cv2.putText(self.img, label, (px, py), cv2.FONT_HERSHEY_DUPLEX, fs, color, th, cv2.LINE_AA)

    def blend(self, mask: np.ndarray, color, alpha: float) -> None:
        """Tint the masked pixels towards color (only those pixels are touched)."""
        if not mask.any():
            return
        px = self.img[mask].astype(np.float32)
        self.img[mask] = np.clip(px * (1 - alpha) + np.float32(color) * alpha + 0.5, 0, 255).astype(np.uint8)


def pool(arr: np.ndarray, f: float, out_shape: tuple[int, int]) -> np.ndarray:
    """Downscale keeping thin bright features: max-filter, then nearest-neighbour resize."""
    a = arr.astype(np.float32)
    if f < 1:
        k = int(math.ceil(1 / f))
        a = cv2.dilate(a, np.ones((k, k), np.uint8))
    return cv2.resize(a, (out_shape[1], out_shape[0]), interpolation=cv2.INTER_NEAREST)


def draw_quality(img: np.ndarray, tiles: np.ndarray, ok: float, poor: float) -> np.ndarray:
    c = Canvas(img)
    h, w = c.img.shape[:2]
    rows, cols = tiles.shape
    overlay = c.img.copy()
    for r in range(rows):
        for k in range(cols):
            if tiles[r, k] < ok:
                continue  # plain wall: no fine detail to judge focus by
            x0, x1 = k * w // cols, (k + 1) * w // cols
            y0, y1 = r * h // rows, (r + 1) * h // rows
            cv2.rectangle(overlay, (x0, y0), (x1, y1), OK, -1)
    c.img = cv2.addWeighted(overlay, 0.35, c.img, 0.65, 0)
    for k in range(1, cols):
        cv2.line(c.img, (k * w // cols, 0), (k * w // cols, h), WHITE, 1, cv2.LINE_AA)
    for r in range(1, rows):
        cv2.line(c.img, (0, r * h // rows), (w, r * h // rows), WHITE, 1, cv2.LINE_AA)
    return c.img


def draw_marker(img: np.ndarray, corners: np.ndarray | None) -> np.ndarray:
    c = Canvas(img)
    if corners is not None:
        pts = np.array([c.p(x, y) for x, y in corners], np.int32)
        cv2.polylines(c.img, [pts], True, (80, 220, 80), c.t * 2, cv2.LINE_AA)
        for i, (x, y) in enumerate(corners):
            cv2.circle(c.img, c.p(x, y), c.t * 4, (80, 220, 80), -1, cv2.LINE_AA)
            c.text(str(i + 1), x + 14 / c.f, y - 10 / c.f, scale=0.9)
    return c.img


def draw_rectified(rect: np.ndarray, px_per_mm: float | None, marker_poly) -> np.ndarray:
    c = Canvas(rect)
    h, w = c.img.shape[:2]
    if px_per_mm:
        step = 10 * px_per_mm * c.f
        grid = c.img.copy()
        if step >= 6:
            for i in range(1, int(w / step) + 1):
                x = int(round(i * step))
                cv2.line(grid, (x, 0), (x, h), WHITE, 2 if i % 5 == 0 else 1, cv2.LINE_AA)
            for i in range(1, int(h / step) + 1):
                y = int(round(i * step))
                cv2.line(grid, (0, y), (w, y), WHITE, 2 if i % 5 == 0 else 1, cv2.LINE_AA)
        c.img = cv2.addWeighted(grid, 0.35, c.img, 0.65, 0)
        bar = int(round(50 * px_per_mm * c.f))
        x0, y0 = 24, h - 28
        cv2.rectangle(c.img, (x0 - 8, y0 - 40), (x0 + bar + 8, y0 + 14), (20, 20, 20), -1)
        cv2.line(c.img, (x0, y0), (x0 + bar, y0), WHITE, c.t + 1)
        for x in (x0, x0 + bar):
            cv2.line(c.img, (x, y0 - 8), (x, y0 + 8), WHITE, c.t)
        c.text("50 mm", (x0 + 2) / c.f, (y0 - 14) / c.f, scale=0.9)
    if marker_poly:
        pts = np.array([c.p(x, y) for x, y in marker_poly], np.int32)
        cv2.polylines(c.img, [pts], True, (80, 220, 80), c.t, cv2.LINE_AA)
    return c.img


def draw_darkness(response: np.ndarray, exclusion: np.ndarray, high: float) -> np.ndarray:
    h, w = response.shape
    f = min(1.0, DISPLAY_SIDE / max(h, w))
    shape = (round(h * f), round(w * f))
    r = pool(np.clip(response, 0, None), f, shape)
    r = np.clip(r / max(high * 1.6, 1.0), 0, 1)
    img = cv2.applyColorMap((r * 255).astype(np.uint8), cv2.COLORMAP_INFERNO)
    ex = cv2.resize(exclusion, (shape[1], shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    img[ex] = (img[ex] * 0.25 + 40).astype(np.uint8)
    return img


def draw_candidates(candidates: np.ndarray, exclusion: np.ndarray) -> np.ndarray:
    h, w = candidates.shape
    f = min(1.0, DISPLAY_SIDE / max(h, w))
    shape = (round(h * f), round(w * f))
    m = pool((candidates > 0).astype(np.uint8), f, shape) > 0
    img = np.full((*shape, 3), 22, np.uint8)
    ex = cv2.resize(exclusion, (shape[1], shape[0]), interpolation=cv2.INTER_NEAREST) > 0
    img[ex] = (52, 52, 52)
    img[m] = WHITE
    return img


def draw_filter(rect: np.ndarray, candidates: np.ndarray, reasons: list[str | None], max_labels: int = 10) -> np.ndarray:
    c = Canvas(rect, dim=0.55)
    shape = c.img.shape[:2]
    n = len(reasons)
    kind = np.zeros(n, np.float32)  # 0 none, 1 speck, 2 rejected, 3 kept
    for i, r in enumerate(reasons):
        if i == 0:
            continue
        kind[i] = 3 if r is None else 1 if r == "speck" else 2
    k = pool(kind[candidates], c.f, shape)
    c.blend(k == 1, SPECK, 0.6)
    c.blend(k == 2, REJECT, 0.85)
    c.blend(k == 3, CRACK, 0.9)

    # Label the biggest rejected regions with their reason.
    labelled = []
    for i, sl in enumerate(find_objects(candidates), start=1):
        if sl is None or i >= n:
            continue
        r = reasons[i]
        if r is None or r == "speck":
            continue
        ys, xs = sl
        size = (ys.stop - ys.start) * (xs.stop - xs.start)
        labelled.append((size, r, (xs.start + xs.stop) / 2, float(ys.start)))
    for _, r, x, y in sorted(labelled, reverse=True)[:max_labels]:
        c.text(r, x, y - 8 / c.f, color=(170, 205, 255), scale=0.75)
    return c.img


def draw_centerlines(rect: np.ndarray, cracks, px_per_mm: float | None, color_of=None) -> np.ndarray:
    c = Canvas(rect, dim=0.5)
    shape = c.img.shape[:2]
    by_color: dict[tuple, np.ndarray] = {}  # one mask, and one thickening pass, per colour
    for cr in cracks:
        color = tuple(color_of(cr) if color_of else (255, 230, 120))
        m = by_color.get(color)
        if m is None:
            m = by_color[color] = np.zeros(shape, np.uint8)
        pts = np.round(cr.centerline * c.f).astype(int)
        pts[:, 0] = np.clip(pts[:, 0], 0, shape[1] - 1)
        pts[:, 1] = np.clip(pts[:, 1], 0, shape[0] - 1)
        m[pts[:, 1], pts[:, 0]] = 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (c.t + 1, c.t + 1))
    for color, m in by_color.items():
        c.img[cv2.dilate(m, kernel) > 0] = color
    return c.img


def draw_widths(rect: np.ndarray, cracks, max_ticks: int = 70) -> np.ndarray:
    c = Canvas(rect, dim=0.55)
    m = np.zeros(c.img.shape[:2], np.uint8)  # all crack outlines, tinted in one pass
    for cr in cracks:
        poly = np.round(np.asarray(cr.polygon, np.float64).reshape(-1, 2) * c.f).astype(np.int32)
        if len(poly) >= 3:
            cv2.fillPoly(m, [poly], 1)
    c.blend(m > 0, CRACK, 0.35)
    for cr in cracks:
        if not cr.samples:
            continue
        ws = np.array([s[2] for s in cr.samples])
        lo, hi = float(ws.min()), float(max(ws.max(), ws.min() + 1e-6))
        step = max(1, len(cr.samples) // max_ticks)
        for x, y, wd, nx, ny in cr.samples[::step]:
            half = max(wd / 2, 1.5 / c.f) + 2 / c.f
            a = c.p(x - nx * half, y - ny * half)
            b = c.p(x + nx * half, y + ny * half)
            v = (wd - lo) / (hi - lo)
            color = tuple(int(u) for u in VIRIDIS[int(v * 255)])
            cv2.line(c.img, a, b, color, max(1, c.t - 1), cv2.LINE_AA)
        if cr.widest_point:
            x, y = cr.widest_point
            cv2.circle(c.img, c.p(x, y), c.t * 5, WHITE, c.t, cv2.LINE_AA)
    return c.img


def draw_patterns(rect: np.ndarray, cracks, patterns: dict[int, dict]) -> np.ndarray:
    img = draw_centerlines(rect, cracks, None, color_of=lambda cr: PATTERN_COLORS.get((patterns.get(cr.id) or {}).get("pattern"), WHITE))
    c = Canvas.__new__(Canvas)
    c.img, c.f, c.t = img, min(1.0, DISPLAY_SIDE / max(rect.shape[:2])), max(2, round(max(img.shape[:2]) / 550))
    for cr in cracks:
        p = patterns.get(cr.id)
        if p:
            x0, y0, bw, bh = cr.bbox
            c.text(f"#{cr.id} {p['pattern']}", x0, y0 - 10 / c.f, color=PATTERN_COLORS[p["pattern"]], scale=0.85)
    return c.img


def tag_cracks(img: np.ndarray, scale_f: float, cracks, text_of) -> np.ndarray:
    c = Canvas.__new__(Canvas)
    c.img, c.f, c.t = img, scale_f, max(2, round(max(img.shape[:2]) / 550))
    for cr in cracks:
        x, y = cr.widest_point or [cr.bbox[0], cr.bbox[1]]
        c.text(text_of(cr), x + 14 / scale_f, y - 14 / scale_f, scale=0.85)
    return c.img
