// Types mirror contracts/openapi.json (generated from backend/app/schemas.py).

export type RiskLevel = "low" | "medium" | "high" | "critical";
export type TrendStatus = "stable" | "growing" | "insufficient_data";

export interface ApiWarning { code: string; message: string }

export interface Crack {
  id: number;
  width_max_mm: number | null;
  width_median_mm: number | null;
  length_mm: number | null;
  width_max_px: number | null;
  width_median_px: number | null;
  length_px: number;
  below_resolution: boolean;
  width_category: number | null;
  category_label: string | null;
  confidence: number;
  polygon: [number, number][];
  bbox: [number, number, number, number];
  widest_point: [number, number] | null;
  /** Width readings along the centre line: [x_px, y_px, width_mm] in rectified px. Null without a scale. */
  trace?: [number, number, number][] | null;
  pattern?: "vertical" | "horizontal" | "diagonal" | "stepped" | null;
  pattern_note?: string | null;
  angle_deg?: number | null;
}

export type StageStatus = "ok" | "warn" | "fail" | "skip";

export interface WidthProfile {
  t_px: number[];
  darkness: number[];
  baseline: number;
  half: number;
  left_px: number;
  right_px: number;
  width_px: number;
  width_mm?: number;
  px_per_mm?: number;
}

export interface Stage {
  key: string;
  title: string;
  summary: string;
  status: StageStatus;
  duration_ms: number;
  image_url: string | null;
  metrics: { label: string; value: string }[];
  details: Record<string, unknown> | null;
}

export interface Scan {
  id: string;
  building_id: string;
  location_tag: string;
  captured_at: string;
  created_at: string;
  scale: {
    source: "aruco" | "coin" | "none";
    px_per_mm: number | null;
    reference_size_mm: number | null;
    confidence: number;
    perspective_corrected: boolean;
    resolution_limit_mm: number | null;
    reference_polygon: [number, number][] | null;
  };
  image: { width: number; height: number; original_url: string; rectified_url: string; overlay_url: string; mask_url: string };
  cracks: Crack[];
  summary: { crack_count: number; max_width_mm: number | null; total_length_mm: number | null };
  growth: {
    previous_scan_id: string;
    previous_captured_at: string;
    days_since_previous: number;
    previous_max_width_mm: number | null;
    max_width_change_mm: number | null;
    rate_mm_per_30d: number | null;
    noise_floor_mm: number;
    significant: boolean;
  } | null;
  risk: { level: RiskLevel; width_category: number; category_label: string; reasons: string[]; disclaimer: string } | null;
  warnings: ApiWarning[];
  processing_ms: number;
  stages?: Stage[];
}

export interface LocationSummary {
  location_tag: string;
  scan_count: number;
  latest_scan_id: string;
  latest_captured_at: string;
  latest_max_width_mm: number | null;
  latest_risk_level: RiskLevel | null;
  trend_status: TrendStatus;
}

export interface Building {
  id: string;
  name: string;
  address: string | null;
  ward: string | null;
  lat: number | null;
  lng: number | null;
  year_built: number | null;
  created_at: string;
  scan_count: number;
  risk_level: RiskLevel | null;
  locations: LocationSummary[];
}

export interface HistoryPoint {
  scan_id: string;
  captured_at: string;
  max_width_mm: number | null;
  total_length_mm: number | null;
  crack_count: number;
  risk_level: RiskLevel | null;
  overlay_url: string;
}

export interface LocationHistory {
  building_id: string;
  location_tag: string;
  points: HistoryPoint[];
  trend: {
    status: TrendStatus;
    first_max_width_mm: number | null;
    latest_max_width_mm: number | null;
    change_mm: number | null;
    rate_mm_per_30d: number | null;
    significant: boolean;
    days_covered: number;
  };
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { cache: "no-store", ...init });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the StructScan server. Check that it is running and you are on the same network.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(res.status, err?.code ?? "HTTP_ERROR", err?.message ?? `Request failed (${res.status}).`);
  }
  return body as T;
}

export const historyPath = (buildingId: string, tag: string) =>
  `/buildings/${encodeURIComponent(buildingId)}/locations/${encodeURIComponent(tag)}/history`;
