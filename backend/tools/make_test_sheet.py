"""Printable A4 accuracy sheet: the 50 mm marker plus black lines of known width.

Print at 100% ("actual size"), check the ruler and the marker's black square with a real
ruler, then photograph the sheet with a phone and scan it in StructScan. The widths it
reports can be compared with the printed widths, through a real camera and lens.

    uv run python -m tools.make_test_sheet            # writes ../docs/test-sheet.pdf
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from structscan.scale import ARUCO_DICT_ID

DPI = 300
MM = DPI / 25.4
A4 = (210, 297)
MARKER_MM = 50.0
# (width mm, label); drawn top to bottom, each 80 mm long (below the 100 mm joint-filter length)
LINES = [(0.5, "0.5"), (1.0, "1"), (2.0, "2"), (3.0, "3"), (5.0, "5")]
WAVY_MM = 1.5


def px(v_mm: float) -> int:
    return int(round(v_mm * MM))


def draw_sheet() -> np.ndarray:
    W, H = px(A4[0]), px(A4[1])
    s = np.full((H, W), 255, np.uint8)
    font = cv2.FONT_HERSHEY_SIMPLEX

    # Text and ruler in light grey so StructScan does not mark them; only the black lines are "cracks".
    def text(t, x_mm, y_mm, size=0.9, thick=2, colour=175):
        cv2.putText(s, t, (px(x_mm), px(y_mm)), font, size * DPI / 300, colour, thick, cv2.LINE_AA)

    text("StructScan accuracy sheet - print at 100% (actual size)", 15, 16, 1.25, 3)
    text("Check: the ruler is 100 mm and the marker's black square is 50 mm.", 15, 23, 0.85)

    # ruler: 100 mm with mm ticks
    x0, y0 = px(15), px(34)
    cv2.line(s, (x0, y0), (x0 + px(100), y0), 175, 3)
    for i in range(101):
        h = px(4 if i % 10 == 0 else 2.5 if i % 5 == 0 else 1.5)
        cv2.line(s, (x0 + px(i), y0), (x0 + px(i), y0 + h), 175, 2)
        if i % 10 == 0:
            text(str(i), 15 + i - 1.5, 44, 0.6, 2)

    # marker, top right, with the same white margin as the app's printable marker
    side = px(MARKER_MM)
    dictionary = cv2.aruco.getPredefinedDictionary(ARUCO_DICT_ID)
    marker = cv2.aruco.generateImageMarker(dictionary, 0, side)
    mx, my = px(145), px(30)
    s[my:my + side, mx:mx + side] = marker
    text("50 mm", 160, 87, 0.7)

    # straight lines of known width, 80 mm long, 26 mm apart; labels 12 mm to the left
    y = 105.0
    for w_mm, label in LINES:
        cv2.rectangle(s, (px(40), px(y - w_mm / 2)), (px(120), px(y + w_mm / 2) - 1), 0, -1)
        text(f"{label} mm", 15, y + 1.5, 0.75)
        y += 26.0

    # wavy, crack-like line of constant width
    t = np.linspace(0, 80, 400)
    pts = np.stack([px(40) + t * MM, px(y + 4) + np.sin(t / 9.0) * px(5) + np.sin(t / 3.1) * px(1.2)], axis=1)
    cv2.polylines(s, [pts.astype(np.int32).reshape(-1, 1, 2)], False, 0, px(WAVY_MM), cv2.LINE_8)  # hard edges: true width
    text(f"{WAVY_MM:g} mm", 15, y + 5.5, 0.75)

    text("Photograph the whole sheet with the marker in view: straight on, about 30 deg and about 45 deg.", 15, 280, 0.75)
    text("Lines top to bottom: 0.5, 1, 2, 3, 5 mm, then a 1.5 mm wavy line.", 15, 287, 0.75)
    return s


def main() -> None:
    out = Path(__file__).resolve().parents[2] / "docs" / "test-sheet.pdf"
    out.parent.mkdir(exist_ok=True)
    Image.fromarray(draw_sheet()).save(out, "PDF", resolution=DPI)
    print(f"Wrote {out}")


if __name__ == "__main__":
    main()
