"""Fill the local database with demo buildings and months of scans (synthetic photos).

Run from backend/:  uv run python -m tools.seed_demo
The buildings are fictional demo data.
"""

from __future__ import annotations

import cv2
from fastapi.testclient import TestClient

from tests.synth import make_scene

BUILDINGS = [
    dict(id="sai-niwas-b", name="Sai Niwas CHS, Wing B (demo)", address="Kurla West, Mumbai", ward="L Ward",
         lat=19.0726, lng=72.8794, year_built=1984),
    dict(id="shanti-kunj", name="Shanti Kunj (demo)", address="Goregaon West, Mumbai", ward="P/South Ward",
         lat=19.1663, lng=72.8526, year_built=1979),
    dict(id="gulmohar-apts", name="Gulmohar Apartments (demo)", address="Bandra West, Mumbai", ward="H/West Ward",
         lat=19.0596, lng=72.8295, year_built=1991),
]

# (building, location, [(date, crack widths mm)])
SERIES = [
    ("sai-niwas-b", "stair-left-wall", [("2026-08-20", [0.8]), ("2026-09-20", [1.3]),
                                        ("2026-10-20", [2.2]), ("2026-11-20", [3.6, 0.6])]),
    ("sai-niwas-b", "flat-302-bedroom", [("2026-09-05", [0.4]), ("2026-11-05", [0.45])]),
    ("shanti-kunj", "terrace-parapet", [("2026-08-10", [0.6, 0.5]), ("2026-09-10", [0.62, 0.5]),
                                        ("2026-11-10", [0.6, 0.52])]),
    ("gulmohar-apts", "basement-column-c4", [("2026-09-01", [6.0]), ("2026-11-01", [6.1])]),
]


def jpeg(widths: list[float], seed: int, with_marker: bool = True, layout_seed: int | None = None) -> bytes:
    img = make_scene(widths, px_per_mm=8, seed=seed, with_marker=with_marker, layout_seed=layout_seed).image
    return cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tobytes()


def seed(client: TestClient) -> dict[str, dict]:
    """Seed via the public API. Returns a few responses useful as contract examples."""
    out: dict[str, dict] = {}
    for b in BUILDINGS:
        r = client.post("/buildings", json=b)
        assert r.status_code in (201, 409), r.text
    for n, (building, location, scans) in enumerate(SERIES):
        # One wall and crack path per location, re-photographed each visit: only width and noise change.
        for k, (day, widths) in enumerate(scans):
            r = client.post("/scans", data={"building_id": building, "location_tag": location,
                                            "captured_at": f"{day}T10:30:00Z"},
                            files={"image": ("scan.jpg", jpeg(widths, seed=n * 10 + k, layout_seed=n), "image/jpeg")})
            assert r.status_code == 201, r.text
            out[f"{building}/{location}/{k}"] = r.json()
    r = client.post("/scans", data={"building_id": "shanti-kunj", "location_tag": "lobby-wall"},
                    files={"image": ("scan.jpg", jpeg([1.5], seed=99, with_marker=False), "image/jpeg")})
    out["no_scale"] = r.json()
    return out


if __name__ == "__main__":
    from app.main import app, store

    if store.list_buildings():
        raise SystemExit(f"Database already has data ({store.data_dir}). Delete that folder to reseed.")
    results = seed(TestClient(app))
    print(f"Seeded {len(BUILDINGS)} buildings and {len(results)} scans into {store.data_dir}")
