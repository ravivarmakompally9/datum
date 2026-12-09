"""Print the synthetic-benchmark accuracy table used in the README.

Run from backend/:  uv run python -m tools.accuracy_report
"""

import numpy as np

from structscan import analyze
from tests.evaluate import match
from tests.synth import make_scene

WIDTHS = [0.5, 1.0, 2.0, 4.0, 8.0]
SCENARIOS = [
    ("Straight-on photo, 8 px/mm", dict(px_per_mm=8)),
    ("Tilted photo (perspective corrected)", dict(px_per_mm=8, tilt=0.12)),
    ("Low-contrast cracks", dict(px_per_mm=8, darkness=35)),
    ("Heavy blur + noise", dict(px_per_mm=8, blur_sigma=2.0, noise_sigma=6)),
]


def main() -> None:
    print("| Scenario | Cracks found | Mean width error | Max width error | Mean length error |")
    print("|---|---|---|---|---|")
    for name, kw in SCENARIOS:
        w_err, l_err, found = [], [], 0
        for seed in range(5):
            scene = make_scene(WIDTHS, seed=seed, **kw)
            for m in match(scene, analyze(scene.image)):
                if m.measured_width_mm is None:
                    continue
                found += 1
                w_err.append(abs(m.width_error_mm))
                l_err.append(abs(m.length_error_pct))
        total = 5 * len(WIDTHS)
        print(f"| {name} | {found}/{total} | {np.mean(w_err):.2f} mm | {np.max(w_err):.2f} mm | {np.mean(l_err):.1f}% |")


if __name__ == "__main__":
    main()
