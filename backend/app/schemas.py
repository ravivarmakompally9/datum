"""API response and request models. These ARE the contract: contracts/openapi.json is generated from them.

Conventions: every length is in millimetres and named ``*_mm``; pixel values are
``*_px`` and refer to the rectified image (``image.rectified_url``), which is
the image every polygon and point is drawn on. Timestamps are ISO 8601 UTC.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

RiskLevel = Literal["low", "medium", "high", "critical"]
ScaleSource = Literal["aruco", "coin", "none"]
TrendStatus = Literal["stable", "growing", "insufficient_data"]


class ApiWarning(BaseModel):
    code: str = Field(examples=["NO_SCALE_REFERENCE"])
    message: str


class ScaleInfo(BaseModel):
    source: ScaleSource = Field(description="What gave the mm scale. 'none' means no mm values are reported.")
    px_per_mm: float | None = Field(description="Pixels per millimetre in the rectified image.")
    reference_size_mm: float | None = Field(description="Marker side or coin diameter used.")
    confidence: float = Field(ge=0, le=1)
    perspective_corrected: bool
    resolution_limit_mm: float | None = Field(
        description="Smallest crack width this photo can measure reliably. Narrower cracks are flagged."
    )
    reference_polygon: list[list[float]] | None = Field(description="Outline of the marker/coin, rectified px.")


class ImageUrls(BaseModel):
    width: int = Field(description="Rectified image width in px.")
    height: int
    original_url: str
    rectified_url: str = Field(description="Perspective-corrected photo. All coordinates refer to this image.")
    overlay_url: str = Field(description="Rectified photo with cracks drawn and labelled (ready to display).")
    mask_url: str = Field(description="Binary PNG, white = crack pixels.")


class CrackOut(BaseModel):
    id: int = Field(description="1 = widest crack in this scan.")
    width_max_mm: float | None = Field(description="Widest point (95th percentile of local widths).")
    width_median_mm: float | None
    length_mm: float | None
    width_max_px: float | None
    width_median_px: float | None
    length_px: float
    below_resolution: bool = Field(description="True when the crack is narrower than the photo can resolve.")
    width_category: int | None = Field(description="Damage category 0-5 by width (BRE Digest 251).")
    category_label: str | None
    confidence: float = Field(ge=0, le=1)
    polygon: list[list[float]] = Field(description="Crack outline [[x, y], ...] in rectified px.")
    bbox: list[int] = Field(description="[x, y, width, height] in rectified px.")
    widest_point: list[float] | None = Field(description="[x, y] where the max width was measured.")
    trace: list[list[float]] | None = Field(
        default=None, description="Width readings along the centre line, [[x_px, y_px, width_mm], ...] in rectified px "
                                  "(up to 400). None when there is no scale.")
    pattern: Literal["vertical", "horizontal", "diagonal", "stepped"] | None = Field(
        default=None, description="Direction the crack runs, relative to the marker's edges. Information only.")
    pattern_note: str | None = Field(default=None, description="What this pattern usually means, for the engineer.")
    angle_deg: float | None = Field(default=None, description="Main direction, degrees off horizontal (0-90).")


class Summary(BaseModel):
    crack_count: int
    max_width_mm: float | None
    total_length_mm: float | None


class Growth(BaseModel):
    previous_scan_id: str
    previous_captured_at: str
    days_since_previous: float
    previous_max_width_mm: float | None
    max_width_change_mm: float | None
    rate_mm_per_30d: float | None = Field(description="Null when scans are under 7 days apart.")
    noise_floor_mm: float = Field(description="Changes smaller than this are within measurement noise.")
    significant: bool = Field(description="True when the change exceeds the noise floor over at least 7 days.")


class RiskOut(BaseModel):
    level: RiskLevel
    width_category: int
    category_label: str
    reasons: list[str]
    disclaimer: str


class StageMetric(BaseModel):
    label: str
    value: str


class Stage(BaseModel):
    """One step the pipeline ran on this photo, with what it saw and decided."""
    key: str = Field(examples=["width"])
    title: str
    summary: str = Field(description="Plain-language description with this photo's real numbers.")
    status: Literal["ok", "warn", "fail", "skip"]
    duration_ms: float = Field(description="Server time for this step. 0 when timed with a neighbouring step (see details.timed_with).")
    image_url: str | None = Field(description="The step's picture, longest side at most 1600 px.")
    metrics: list[StageMetric]
    details: dict | None = Field(default=None, description="Step-specific data, e.g. the width profile at the widest point.")


class ScanResult(BaseModel):
    id: str = Field(examples=["scn_3f9a1c2b7d"])
    building_id: str
    location_tag: str = Field(description="Where on the building, chosen by the user, e.g. 'stair-left-wall'.")
    captured_at: str
    created_at: str
    scale: ScaleInfo
    image: ImageUrls
    cracks: list[CrackOut]
    summary: Summary
    growth: Growth | None = Field(description="Change since the previous scan at the same building + location.")
    risk: RiskOut | None = Field(description="Null when there is no mm scale or no crack found.")
    warnings: list[ApiWarning]
    processing_ms: int
    stages: list[Stage] = Field(default_factory=list, description="Every pipeline step, in order. Empty for scans made before steps were recorded.")


class HistoryPoint(BaseModel):
    scan_id: str
    captured_at: str
    max_width_mm: float | None
    total_length_mm: float | None
    crack_count: int
    risk_level: RiskLevel | None
    overlay_url: str


class Trend(BaseModel):
    status: TrendStatus
    first_max_width_mm: float | None
    latest_max_width_mm: float | None
    change_mm: float | None
    rate_mm_per_30d: float | None
    significant: bool
    days_covered: float


class LocationHistory(BaseModel):
    building_id: str
    location_tag: str
    points: list[HistoryPoint] = Field(description="Oldest first.")
    trend: Trend


class BuildingIn(BaseModel):
    id: str | None = Field(default=None, description="Optional slug; generated if omitted.", examples=["kurla-sai-niwas"])
    name: str = Field(examples=["Sai Niwas CHS, Wing B"])
    address: str | None = None
    ward: str | None = Field(default=None, examples=["L Ward"])
    lat: float | None = None
    lng: float | None = None
    year_built: int | None = None


class LocationSummary(BaseModel):
    location_tag: str
    scan_count: int
    latest_scan_id: str
    latest_captured_at: str
    latest_max_width_mm: float | None
    latest_risk_level: RiskLevel | None
    trend_status: TrendStatus


class Building(BuildingIn):
    id: str
    created_at: str
    scan_count: int
    risk_level: RiskLevel | None = Field(description="Worst latest risk across its locations.")
    locations: list[LocationSummary]


class ErrorBody(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorBody
