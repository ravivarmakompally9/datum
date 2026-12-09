"""Risk triage from crack width and growth.

Width categories follow the widely used crack-damage classification for
masonry walls (BRE Digest 251), which grades visible damage by crack width.
Growth is the stronger signal: a crack that keeps widening is "active"
whatever its current size.

This is triage to decide which buildings an engineer should see first. It is
not a structural assessment.
"""

from __future__ import annotations

from dataclasses import dataclass, field

# (upper width limit in mm, category, label)
WIDTH_CATEGORIES = [
    (0.1, 0, "Negligible"),
    (1.0, 1, "Very slight"),
    (5.0, 2, "Slight"),
    (15.0, 3, "Moderate"),
    (25.0, 4, "Severe"),
    (float("inf"), 5, "Very severe"),
]

LEVELS = ["low", "medium", "high", "critical"]

ACTIVE_GROWTH_MM_PER_30D = 0.2  # sustained widening above this marks the crack active
FAST_GROWTH_MM_PER_30D = 1.0

DISCLAIMER = (
    "Automated triage from photo measurements, not a structural assessment. "
    "A licensed structural engineer must inspect before any decision about the building."
)


def width_category(width_mm: float) -> tuple[int, str]:
    for limit, cat, label in WIDTH_CATEGORIES:
        if width_mm <= limit:
            return cat, label
    return 5, "Very severe"


@dataclass
class Risk:
    level: str
    width_category: int
    category_label: str
    reasons: list[str] = field(default_factory=list)
    disclaimer: str = DISCLAIMER


def assess(max_width_mm: float, growth_mm_per_30d: float | None = None) -> Risk:
    cat, label = width_category(max_width_mm)
    reasons = [f"Widest crack {max_width_mm:.2f} mm: category {cat} ({label})."]
    level = {0: 0, 1: 0, 2: 1, 3: 2, 4: 3, 5: 3}[cat]

    if growth_mm_per_30d is not None:
        if growth_mm_per_30d >= FAST_GROWTH_MM_PER_30D:
            level = min(3, level + 2)
            reasons.append(f"Widening fast: +{growth_mm_per_30d:.2f} mm per 30 days.")
        elif growth_mm_per_30d >= ACTIVE_GROWTH_MM_PER_30D:
            level = min(3, level + 1)
            reasons.append(f"Active crack: widening +{growth_mm_per_30d:.2f} mm per 30 days.")
        else:
            reasons.append("Stable since the previous scan.")
    else:
        reasons.append("First scan at this location: rescan in 30 days to check for growth.")

    if level >= 2:
        reasons.append("Recommend inspection by a structural engineer.")
    return Risk(level=LEVELS[level], width_category=cat, category_label=label, reasons=reasons)
