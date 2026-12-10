"""End-to-end API test: upload scans over time and read back history and risk."""

import importlib
import os

import cv2
import pytest
from fastapi.testclient import TestClient

from .synth import make_scene


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    os.environ["STRUCTSCAN_DATA_DIR"] = str(tmp_path_factory.mktemp("data"))
    import app.store
    import app.main
    importlib.reload(app.store)
    importlib.reload(app.main)
    return TestClient(app.main.app)


def _jpeg(widths, seed):
    ok, buf = cv2.imencode(".jpg", make_scene(widths, px_per_mm=8, seed=seed).image, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()


def _scan(client, widths, when, seed=0):
    r = client.post("/scans", data={"building_id": "Sai Niwas B", "location_tag": "Stair left wall",
                                    "captured_at": when},
                    files={"image": ("wall.jpg", _jpeg(widths, seed), "image/jpeg")})
    assert r.status_code == 201, r.text
    return r.json()


def test_scan_growth_history_and_building(client):
    first = _scan(client, [0.8], "2026-09-01T10:00:00Z")
    assert first["scale"]["source"] == "aruco"
    assert first["summary"]["crack_count"] == 1
    assert first["growth"] is None
    assert first["risk"]["level"] == "low"
    assert client.get(first["image"]["overlay_url"]).status_code == 200

    second = _scan(client, [2.5], "2026-10-15T10:00:00Z")
    assert second["growth"]["previous_scan_id"] == first["id"]
    assert second["growth"]["max_width_change_mm"] == pytest.approx(1.7, abs=0.2)
    assert second["risk"]["level"] in ("high", "critical")  # slight crack, but widening fast

    hist = client.get("/buildings/sai-niwas-b/locations/stair-left-wall/history").json()
    assert [p["scan_id"] for p in hist["points"]] == [first["id"], second["id"]]
    assert hist["trend"]["status"] == "growing"

    b = client.get("/buildings/sai-niwas-b").json()
    assert b["scan_count"] == 2 and b["risk_level"] == second["risk"]["level"]
    assert client.get(f"/scans/{second['id']}").json()["id"] == second["id"]


def test_errors_use_error_envelope(client):
    r = client.get("/scans/scn_missing")
    assert r.status_code == 404 and r.json()["error"]["code"] == "SCAN_NOT_FOUND"
    r = client.post("/scans", data={"building_id": "x", "location_tag": "y"},
                    files={"image": ("bad.jpg", b"not an image", "image/jpeg")})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_IMAGE"


def test_printable_marker(client):
    r = client.get("/markers/aruco.png?size_mm=50")
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"


def _scan_at(client, location, widths, when, seed):
    r = client.post("/scans", data={"building_id": "noise-check", "location_tag": location, "captured_at": when},
                    files={"image": ("wall.jpg", _jpeg(widths, seed), "image/jpeg")})
    assert r.status_code == 201, r.text
    return r.json()


def test_rephotograph_noise_is_not_growth(client):
    # Same crack photographed twice two days apart: a small difference must not raise the alarm.
    _scan_at(client, "two-days", [0.8], "2026-11-01T10:00:00Z", seed=21)
    again = _scan_at(client, "two-days", [0.95], "2026-11-03T10:00:00Z", seed=22)
    assert again["growth"]["rate_mm_per_30d"] is None and again["growth"]["significant"] is False
    assert again["risk"]["level"] == "low"

    # A month apart but within the noise floor: stable, not growing.
    _scan_at(client, "month", [0.8], "2026-10-01T10:00:00Z", seed=23)
    later = _scan_at(client, "month", [0.9], "2026-11-01T10:00:00Z", seed=24)
    assert later["growth"]["significant"] is False
    assert later["risk"]["level"] == "low"
    hist = client.get("/buildings/noise-check/locations/month/history").json()
    assert hist["trend"]["status"] == "stable"


def test_parallel_reads_do_not_collide(client):
    from concurrent.futures import ThreadPoolExecutor
    _scan(client, [1.0], "2026-08-01T10:00:00Z", seed=31)
    url = "/buildings/sai-niwas-b/locations/stair-left-wall/history"
    with ThreadPoolExecutor(max_workers=12) as pool:
        codes = list(pool.map(lambda _: client.get(url).status_code, range(60)))
    assert set(codes) == {200}


def test_every_pipeline_step_is_recorded(client):
    r = client.post("/scans", data={"building_id": "Sai Niwas B", "location_tag": "Lobby column"},
                    files={"image": ("wall.jpg", _jpeg([1.2, 3.0], 41), "image/jpeg")})
    assert r.status_code == 201, r.text
    first = r.json()
    keys = [s["key"] for s in first["stages"]]
    assert keys == ["quality", "marker", "rectify", "darkness", "candidates", "filter", "length", "width",
                    "pattern", "compare", "risk"]
    by_key = {s["key"]: s for s in first["stages"]}
    for key in ("quality", "marker", "rectify", "darkness", "candidates", "filter", "length", "width", "pattern"):
        url = by_key[key]["image_url"]
        assert url, key
        r = client.get(url)
        assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg", key
    assert by_key["compare"]["status"] == "skip"  # first scan of a new spot
    profile = by_key["width"]["details"]["profile"]
    assert profile["width_mm"] == pytest.approx(first["cracks"][0]["width_max_mm"], abs=0.3)
    assert first["cracks"][0]["pattern"] in ("vertical", "horizontal", "diagonal", "stepped")
    # Recorded steps come back unchanged when the scan is read again.
    assert client.get(f"/scans/{first['id']}").json()["stages"] == first["stages"]


def test_full_size_phone_photo_is_saved(client):
    # An 8 MP photo whose straightened view is wider than the output cap, so it is shrunk
    # to fit; that path once leaked float32 values into the result, which could not be saved.
    img = make_scene([2.0], px_per_mm=8, seed=7).image
    big = cv2.resize(img, (3264, 2448), interpolation=cv2.INTER_CUBIC)
    ok, buf = cv2.imencode(".jpg", big, [cv2.IMWRITE_JPEG_QUALITY, 92])
    r = client.post("/scans", data={"building_id": "Sai Niwas B", "location_tag": "Full size photo"},
                    files={"image": ("wall.jpg", buf.tobytes(), "image/jpeg")})
    assert r.status_code == 201, r.text
    assert r.json()["summary"]["max_width_mm"] > 0


def test_crack_trace_matches_reported_width(client):
    r = client.post("/scans", data={"building_id": "Sai Niwas B", "location_tag": "Trace check"},
                    files={"image": ("wall.jpg", _jpeg([2.0], 5), "image/jpeg")})
    assert r.status_code == 201, r.text
    c = r.json()["cracks"][0]
    assert c["trace"] and 20 <= len(c["trace"]) <= 400
    widths = sorted(p[2] for p in c["trace"])
    assert abs(widths[len(widths) // 2] - c["width_median_mm"]) < 0.15
