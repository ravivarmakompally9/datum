"""SQLite persistence for buildings and scans, plus the files each scan produces."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(os.environ.get("STRUCTSCAN_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS buildings (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT,
    ward TEXT,
    lat REAL,
    lng REAL,
    year_built INTEGER,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
    id TEXT PRIMARY KEY,
    building_id TEXT NOT NULL REFERENCES buildings(id),
    location_tag TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    max_width_mm REAL,
    total_length_mm REAL,
    crack_count INTEGER NOT NULL,
    risk_level TEXT,
    result_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS scans_by_location ON scans(building_id, location_tag, captured_at);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_iso(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def to_iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def slug(value: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return s[:64]


class Store:
    def __init__(self, data_dir: Path = DATA_DIR):
        self.data_dir = Path(data_dir)
        self.files_dir = self.data_dir / "files"
        self.files_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()  # one connection shared by worker threads: serialize every use
        self._db = sqlite3.connect(self.data_dir / "structscan.db", check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.executescript(SCHEMA)

    def _all(self, sql: str, args: tuple | list = ()) -> list[dict]:
        with self._lock:
            return [dict(r) for r in self._db.execute(sql, args).fetchall()]

    def _one(self, sql: str, args: tuple | list = ()) -> dict | None:
        rows = self._all(sql, args)
        return rows[0] if rows else None

    # buildings
    def get_building(self, building_id: str) -> dict | None:
        return self._one("SELECT * FROM buildings WHERE id = ?", (building_id,))

    def list_buildings(self) -> list[dict]:
        return self._all("SELECT * FROM buildings ORDER BY created_at")

    def insert_building(self, b: dict) -> dict:
        b = {**b, "created_at": now_iso()}
        with self._lock:
            self._db.execute(
                "INSERT INTO buildings (id, name, address, ward, lat, lng, year_built, created_at) "
                "VALUES (:id, :name, :address, :ward, :lat, :lng, :year_built, :created_at)",
                b,
            )
            self._db.commit()
        return b

    # scans
    def insert_scan(self, result: dict) -> None:
        summary = result["summary"]
        with self._lock:
            self._db.execute(
                "INSERT INTO scans (id, building_id, location_tag, captured_at, created_at, max_width_mm, "
                "total_length_mm, crack_count, risk_level, result_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    result["id"], result["building_id"], result["location_tag"], result["captured_at"],
                    result["created_at"], summary["max_width_mm"], summary["total_length_mm"],
                    summary["crack_count"], result["risk"]["level"] if result["risk"] else None,
                    json.dumps(result),
                ),
            )
            self._db.commit()

    def get_scan(self, scan_id: str) -> dict | None:
        row = self._one("SELECT result_json FROM scans WHERE id = ?", (scan_id,))
        return json.loads(row["result_json"]) if row else None

    def previous_scan(self, building_id: str, location_tag: str, before: str) -> dict | None:
        row = self._one(
            "SELECT result_json FROM scans WHERE building_id = ? AND location_tag = ? AND captured_at < ? "
            "ORDER BY captured_at DESC LIMIT 1",
            (building_id, location_tag, before),
        )
        return json.loads(row["result_json"]) if row else None

    def location_rows(self, building_id: str, location_tag: str | None = None) -> list[dict]:
        sql = "SELECT id, building_id, location_tag, captured_at, max_width_mm, total_length_mm, crack_count, risk_level FROM scans WHERE building_id = ?"
        args: list = [building_id]
        if location_tag is not None:
            sql += " AND location_tag = ?"
            args.append(location_tag)
        sql += " ORDER BY location_tag, captured_at"
        return self._all(sql, args)

    def scan_dir(self, scan_id: str) -> Path:
        d = self.files_dir / "scans" / scan_id
        d.mkdir(parents=True, exist_ok=True)
        return d
