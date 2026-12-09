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
MIN_CHANGE_MM = 0.2  # re-photographing the same crack varies by about this much
MIN_DAYS_FOR_RATE = 7  # rates over shorter gaps amplify measurement noise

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


def growth_significance(change_mm: float | None, days: float, noise_floor_mm: float) -> tuple[float | None, bool]:
    """Return (rate per 30 days, significant).

    A change only counts when it exceeds the measurement noise floor and the
    scans are far enough apart; otherwise two photos of an unchanged crack
    could look like rapid growth.
    """
    if change_mm is None or days < MIN_DAYS_FOR_RATE:
        return None, False
    rate = round(change_mm / days * 30, 2)
    return rate, abs(change_mm) > noise_floor_mm


def assess(
    max_width_mm: float,
    growth_mm_per_30d: float | None = None,
    has_previous: bool = False,
) -> Risk:
    """``growth_mm_per_30d`` must already be filtered for significance (0.0 = no real change)."""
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
    elif has_previous:
        reasons.append(f"Previous scan is under {MIN_DAYS_FOR_RATE} days old: too soon to judge growth.")
    else:
        reasons.append("First scan at this location: rescan in 30 days to check for growth.")

    if level >= 2:
        reasons.append("Recommend inspection by a structural engineer.")
    return Risk(level=LEVELS[level], width_category=cat, category_label=label, reasons=reasons)
