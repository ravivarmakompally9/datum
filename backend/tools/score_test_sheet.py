"""Compare StructScan's widths for photos of the accuracy sheet with the printed widths.

    uv run python -m tools.score_test_sheet scn_abc123 scn_def456 [--api https://structscan.vercel.app/api]

The six long lines (60-95 mm) are matched to the printed widths by size; short marks
(sheet text) and the ruler are ignored.
"""
from __future__ import annotations

import json
import sys
import urllib.request

PRINTED = [0.5, 1.0, 1.58, 2.0, 3.0, 5.0]  # the wavy 1.5 mm line prints about 1.58 mm wide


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
        lines = sorted((c for c in scan["cracks"] if c["length_mm"] and 60 <= c["length_mm"] <= 95),
                       key=lambda c: c["width_median_mm"])
        print(f"{sid}: {scan['scale']['px_per_mm']:.1f} px/mm, {len(lines)} of 6 lines found")
        if len(lines) != len(PRINTED):
            print("   cannot match lines to printed widths:", [c["width_median_mm"] for c in lines]); continue
        for want, c in zip(PRINTED, lines):
            got = c["width_median_mm"]; errors.append(abs(got - want))
            print(f"   printed {want:>4} mm  measured {got:>5} mm  error {got - want:+.2f} mm")
    if errors:
        print(f"mean absolute error {sum(errors) / len(errors):.2f} mm, max {max(errors):.2f} mm over {len(errors)} lines")


if __name__ == "__main__":
    main()
