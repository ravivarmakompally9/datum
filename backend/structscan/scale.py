"""Scale reference detection and perspective rectification.

Measurements in millimetres are only possible when the photo contains an object
of known size. Two references are supported:

* ``aruco`` (preferred): a printed ArUco marker (DICT_4X4_50) of known side
  length. Its four corners give a homography, so the image is warped into a
  fronto-parallel view of the wall before anything is measured. This removes
  the perspective error of a phone held at an angle.
* ``coin`` (opt-in, ``mode="coin"``): a circular coin of known diameter
  (default 27 mm, the Indian 10-rupee coin). It gives a scale but no
  perspective correction, so it is reported with lower confidence. It is
  never used automatically: any round object on a wall (a switch, a bolt head)
  could be mistaken for a coin and silently give wrong millimetres.

If neither is found, ``source`` is ``"none"`` and callers must not report mm.
"""

from __future__ import annotations

import os

from dataclasses import dataclass, field

import cv2
import numpy as np

ARUCO_DICT_ID = cv2.aruco.DICT_4X4_50
DEFAULT_MARKER_MM = 50.0
DEFAULT_COIN_MM = 27.0
MAX_OUTPUT_SIDE = int(os.environ.get("STRUCTSCAN_MAX_OUTPUT_SIDE", "5000"))
# Pixel budget for the straightened image: memory grows with its area, not its longest side.
MAX_OUTPUT_PIXELS = int(os.environ.get("STRUCTSCAN_MAX_OUTPUT_PIXELS", "25000000"))


@dataclass
class Warning_:
    code: str
    message: str


@dataclass
class ScaleResult:
    source: str  # "aruco" | "coin" | "none"
    px_per_mm: float | None
    rectified: np.ndarray  # BGR image in which all measurements are made
    homography: np.ndarray | None  # 3x3, original -> rectified
    exclusion_mask: np.ndarray  # uint8, 255 where the reference object is
    confidence: float
    reference_size_mm: float | None
    reference_polygon: list[list[float]] | None  # in rectified coords
    warnings: list[Warning_] = field(default_factory=list)


def _aruco_detector() -> cv2.aruco.ArucoDetector:
    dictionary = cv2.aruco.getPredefinedDictionary(ARUCO_DICT_ID)
    params = cv2.aruco.DetectorParameters()
    params.cornerRefinementMethod = cv2.aruco.CORNER_REFINE_SUBPIX
    return cv2.aruco.ArucoDetector(dictionary, params)


def _find_marker_corners(gray: np.ndarray) -> list[np.ndarray]:
    """Detect markers, retrying on denoised and upscaled copies (small or noisy markers)."""
    detector = _aruco_detector()
    attempts = [
        (gray, 1.0),
        (cv2.GaussianBlur(gray, (0, 0), 1.0), 1.0),
        (cv2.resize(gray, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC), 2.0),
        (cv2.resize(cv2.GaussianBlur(gray, (0, 0), 1.0), None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC), 2.0),
    ]
    for image, factor in attempts:
        if factor > 1 and max(image.shape) > 8000:
            continue
        corners, ids, _ = detector.detectMarkers(image)
        if ids is not None and len(ids) > 0:
            return [(c + 0.5) / factor - 0.5 for c in corners]
    return []


def detect_aruco(img: np.ndarray, marker_mm: float) -> ScaleResult | None:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    corners = _find_marker_corners(gray)
    if not corners:
        return None

    areas = [cv2.contourArea(c.reshape(-1, 2).astype(np.float32)) for c in corners]
    src = corners[int(np.argmax(areas))].reshape(4, 2).astype(np.float64)

    sides = np.array([np.linalg.norm(src[i] - src[(i + 1) % 4]) for i in range(4)])
    px_per_mm = float(sides.mean()) / marker_mm
    s = marker_mm * px_per_mm
    cx, cy = src.mean(axis=0)
    # ArUco corner order is TL, TR, BR, BL in the marker's own frame.
    dst = np.array(
        [[cx - s / 2, cy - s / 2], [cx + s / 2, cy - s / 2],
         [cx + s / 2, cy + s / 2], [cx - s / 2, cy + s / 2]]
    )
    H = cv2.getPerspectiveTransform(src.astype(np.float32), dst.astype(np.float32))

    h, w = img.shape[:2]
    frame = np.array([[[0, 0], [w, 0], [w, h], [0, h]]], np.float32)
    warped = cv2.perspectiveTransform(frame, H)[0]
    x0, y0 = warped.min(axis=0)
    x1, y1 = warped.max(axis=0)
    # Strong tilt can stretch far-away parts of the frame enormously; keep a
    # window around the marker, which is where the measurement matters.
    reach = 2.0 * max(w, h)
    x0, y0 = max(x0, cx - reach), max(y0, cy - reach)
    x1, y1 = min(x1, cx + reach), min(y1, cy + reach)
    out_w, out_h = x1 - x0, y1 - y0
    # float(): the corners are float32, and numpy scalars would leak into the JSON result.
    scale = float(min(1.0, MAX_OUTPUT_SIDE / max(out_w, out_h), (MAX_OUTPUT_PIXELS / (out_w * out_h)) ** 0.5))

    T = np.array([[scale, 0, -x0 * scale], [0, scale, -y0 * scale], [0, 0, 1]])
    H_total = T @ H
    size = (int(np.ceil(out_w * scale)), int(np.ceil(out_h * scale)))
    rectified = cv2.warpPerspective(
        img, H_total, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
    )
    px_per_mm *= scale

    marker_poly = cv2.perspectiveTransform(src.reshape(1, 4, 2).astype(np.float32), H_total)[0]
    exclusion = np.zeros(rectified.shape[:2], np.uint8)
    cv2.fillConvexPoly(exclusion, marker_poly.astype(np.int32), 255)
    # Cover the white margin printed around the marker (0.25 side) plus edge effects.
    pad = max(5, int(0.35 * marker_mm * px_per_mm))
    exclusion = cv2.dilate(exclusion, cv2.getStructuringElement(cv2.MORPH_RECT, (2 * pad + 1,) * 2))
    # Pixels outside the original frame (border-replicated) are not real wall.
    valid = cv2.warpPerspective(np.full((h, w), 255, np.uint8), H_total, size, flags=cv2.INTER_NEAREST)
    exclusion[valid == 0] = 255

    warnings: list[Warning_] = []
    side_px = marker_mm * px_per_mm
    confidence = 0.95
    if side_px < 60:
        confidence = 0.7
        warnings.append(Warning_(
            "MARKER_TOO_SMALL",
            "The marker is small in the photo. Move closer for accurate millimetre readings.",
        ))
    tilt = sides.max() / max(sides.min(), 1e-6)
    if tilt > 1.6:
        confidence = min(confidence, 0.75)
        warnings.append(Warning_(
            "STRONG_PERSPECTIVE",
            "The photo was taken at a steep angle. Measurements were corrected, "
            "but shooting straight at the wall is more accurate.",
        ))

    return ScaleResult(
        source="aruco",
        px_per_mm=px_per_mm,
        rectified=rectified,
        homography=H_total,
        exclusion_mask=exclusion,
        confidence=confidence,
        reference_size_mm=marker_mm,
        reference_polygon=marker_poly.astype(np.float64).round(1).tolist(),
        warnings=warnings,
    )


def detect_coin(img: np.ndarray, coin_mm: float) -> ScaleResult | None:
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    gray = cv2.GaussianBlur(gray, (5, 5), 1.5)
    circles = cv2.HoughCircles(
        gray, cv2.HOUGH_GRADIENT_ALT, dp=1.5, minDist=min(h, w) / 8,
        param1=300, param2=0.9, minRadius=max(8, min(h, w) // 60), maxRadius=min(h, w) // 4,
    )
    if circles is None or len(circles[0]) == 0:
        return None

    warnings = [Warning_(
        "COIN_SCALE_APPROXIMATE",
        "Scale taken from a coin: no perspective correction. Use the printed marker for best accuracy.",
    )]
    found = circles[0]
    if len(found) > 1:
        warnings.append(Warning_(
            "MULTIPLE_CIRCLES",
            "Several round objects were found; the most circular one was used as the coin.",
        ))
    x, y, r = (float(v) for v in found[0])
    px_per_mm = 2 * r / coin_mm

    exclusion = np.zeros((h, w), np.uint8)
    cv2.circle(exclusion, (int(round(x)), int(round(y))), int(r * 1.2) + 3, 255, -1)
    poly = [[x + r * np.cos(t), y + r * np.sin(t)] for t in np.linspace(0, 2 * np.pi, 24, endpoint=False)]

    return ScaleResult(
        source="coin",
        px_per_mm=px_per_mm,
        rectified=img.copy(),
        homography=None,
        exclusion_mask=exclusion,
        confidence=0.6 if len(found) == 1 else 0.4,
        reference_size_mm=coin_mm,
        reference_polygon=[[round(a, 1), round(b, 1)] for a, b in poly],
        warnings=warnings,
    )


def estimate_scale(
    img: np.ndarray,
    marker_mm: float = DEFAULT_MARKER_MM,
    coin_mm: float = DEFAULT_COIN_MM,
    mode: str = "auto",
) -> ScaleResult:
    """Find a scale reference. ``mode``: "auto"/"aruco" (marker only), "coin" (user says a coin is in frame), "none"."""
    result = None
    if mode in ("auto", "aruco"):
        result = detect_aruco(img, marker_mm)
    if result is None and mode == "coin":
        result = detect_coin(img, coin_mm)
    if result is not None:
        return result

    return ScaleResult(
        source="none",
        px_per_mm=None,
        rectified=img.copy(),
        homography=None,
        exclusion_mask=np.zeros(img.shape[:2], np.uint8),
        confidence=0.0,
        reference_size_mm=None,
        reference_polygon=None,
        warnings=[Warning_(
            "NO_SCALE_REFERENCE",
            "No marker or coin found, so sizes are shown in pixels only. "
            "Place the printed marker next to the crack and scan again.",
        )],
    )
