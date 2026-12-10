"""Write contracts/openapi.json and contracts/examples/*.json from the real API.

Run from backend/:  uv run python -m tools.export_contract
Examples come from a throwaway database, so they are real responses. The images they
reference are copied to contracts/examples/files/ (same paths as /files/... on the API).
"""

from __future__ import annotations

import json
import os
import shutil
import tempfile
from pathlib import Path

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"


def main() -> None:
    os.environ["STRUCTSCAN_DATA_DIR"] = tempfile.mkdtemp(prefix="structscan-contract-")
    from fastapi.testclient import TestClient

    from app.main import app
    from tools.seed_demo import seed

    client = TestClient(app)
    results = seed(client)
    examples = {
        "scan_result.json": results["sai-niwas-b/stair-left-wall/3"],
        "scan_result_first_scan.json": results["sai-niwas-b/stair-left-wall/0"],
        "scan_result_no_scale.json": results["no_scale"],
        "location_history.json": client.get("/buildings/sai-niwas-b/locations/stair-left-wall/history").json(),
        "buildings.json": client.get("/buildings").json(),
        "error_not_found.json": client.get("/scans/scn_doesnotexist").json(),
    }
    (CONTRACTS / "examples").mkdir(parents=True, exist_ok=True)
    for name, body in examples.items():
        (CONTRACTS / "examples" / name).write_text(json.dumps(body, indent=2) + "\n")
    # Copy the images the examples point at, so mock mode can serve them at the same /files/... paths.
    files_root = CONTRACTS / "examples" / "files"
    shutil.rmtree(files_root, ignore_errors=True)
    urls = set()
    for body in examples.values():
        for scan in body if isinstance(body, list) else [body]:
            urls.update(v for v in (scan.get("image") or {}).values() if isinstance(v, str))
            urls.update(p["overlay_url"] for p in scan.get("points", []))
            urls.update(st["image_url"] for st in scan.get("stages", []) if st.get("image_url"))
    for url in sorted(urls):
        target = files_root / url.removeprefix("/files/")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(client.get(url).content)
    (CONTRACTS / "openapi.json").write_text(json.dumps(app.openapi(), indent=2) + "\n")
    print(f"Wrote openapi.json and {len(examples)} examples to {CONTRACTS}")


if __name__ == "__main__":
    main()
