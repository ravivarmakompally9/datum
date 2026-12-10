"""Compare StructScan's widths for photos of the accuracy sheet with the printed widths.

    uv run python -m tools.score_test_sheet scn_abc123 scn_def456 [--api https://structscan.vercel.app/api]

Each printed line is found by where it sits on the sheet, measured from the marker (the
straightened photo is in the marker's frame). The sheet's own text and ruler also show up as dark
marks on white paper; they are listed separately and ignored.
"""
from __future__ import annotations

import json
import sys
import urllib.request

MARKER_AT_MM = (145.0, 30.0)  # marker's top-left corner on the sheet (tools/make_test_sheet.py)
# (printed width, sheet centre x, y in mm). The wavy 1.5 mm line prints about 1.58 mm wide.
LINES = [(0.5, 80, 105), (1.0, 80, 131), (2.0, 80, 157), (3.0, 80, 183), (5.0, 80, 209), (1.58, 80, 239)]


def sheet_position(crack: dict, scale: dict) -> tuple[float, float]:
    ppm = scale["px_per_mm"]
    mx, my = scale["reference_polygon"][0]
    x, y, w, h = crack["bbox"]
    return MARKER_AT_MM[0] + (x + w / 2 - mx) / ppm, MARKER_AT_MM[1] + (y + h / 2 - my) / ppm


def score(scan: dict) -> list[tuple[float, float | None]]:
    """(printed, measured median width) for each printed line; None where it was not found."""
    pos = [(c, *sheet_position(c, scan["scale"])) for c in scan["cracks"]]
    out = []
    for want, cx, cy in LINES:
        near = [c for c, x, y in pos if abs(x - cx) < 15 and abs(y - cy) < 7]
        best = max(near, key=lambda c: c["length_mm"] or 0, default=None)
        out.append((want, best["width_median_mm"] if best else None))
    return out


def main() -> None:
    args = sys.argv[1:]
    api = "https://structscan.vercel.app/api"
    if "--api" in args:
        i = args.index("--api"); api = args[i + 1].rstrip("/"); del args[i:i + 2]
    errors = []
    for sid in args:
        with urllib.request.urlopen(f"{api}/scans/{sid}", timeout=120) as r:
            scan = json.load(r)
        if scan["scale"]["source"] != "aruco":
            print(f"{sid}: marker not found, no millimetres"); continue
        print(f"{sid}: {scan['scale']['px_per_mm']:.1f} px/mm")
        for want, got in score(scan):
            if got is None:
                print(f"   printed {want:>4} mm  not found"); continue
            errors.append(abs(got - want))
            print(f"   printed {want:>4} mm  measured {got:>5} mm  error {got - want:+.2f} mm")
    if errors:
        print(f"mean absolute error {sum(errors) / len(errors):.2f} mm, max {max(errors):.2f} mm over {len(errors)} lines")


if __name__ == "__main__":
    main()
