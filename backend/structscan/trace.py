"""A record of every step the pipeline takes on one photo.

The pipeline runs in about a second, so nobody can watch it. A ``Trace``
keeps what each step saw and decided: a picture, the real numbers, and how
long the step took. The app replays it step by step.

Tracing never changes a measurement: with ``trace=None`` nothing is rendered.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Callable

import numpy as np


@dataclass
class Stage:
    key: str
    title: str
    summary: str
    status: str = "ok"  # ok | warn | fail | skip
    duration_ms: float = 0.0
    image: np.ndarray | None = None
    metrics: list[tuple[str, str]] = field(default_factory=list)
    details: dict | None = None


class Trace:
    def __init__(self) -> None:
        self.stages: list[Stage] = []
        self._t = time.perf_counter()

    def restart_clock(self) -> None:
        self._t = time.perf_counter()

    def add(
        self,
        key: str,
        title: str,
        summary: str,
        *,
        image: Callable[[], np.ndarray] | None = None,
        metrics: list[tuple[str, str]] | None = None,
        status: str = "ok",
        details: dict | None = None,
        duration_ms: float | None = None,
    ) -> Stage:
        """Close the current step. Its time is measured before ``image`` is drawn,
        so rendering the picture is not counted as pipeline work."""
        elapsed = (time.perf_counter() - self._t) * 1000 if duration_ms is None else duration_ms
        if details and details.get("timed_with"):
            elapsed = 0.0
        stage = Stage(key, title, summary, status, round(elapsed, 1), None, metrics or [], details)
        if image is not None:
            stage.image = image()
        self.stages.append(stage)
        self._t = time.perf_counter()
        return stage
