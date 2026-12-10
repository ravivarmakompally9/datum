"""Score crack detection on real photos from the public DeepCrack dataset.

DeepCrack (Liu et al., Neurocomputing 2019; github.com/yhlleo/DeepCrack) has 537
concrete crack photos with hand-drawn crack outlines. The photos carry no printed
marker, so this tests whether StructScan finds the crack, not millimetre accuracy.
The dataset is not included in this repository (no licence is stated); download
dataset/DeepCrack.zip from that repository and unzip it first.

    uv run python -m tools.deepcrack_eval DeepCrack            # scores train_* and test_* folders
    uv run python -m tools.deepcrack_eval DeepCrack --test     # only the 237 test photos

A detected pixel counts as correct within 2 px of the outline, the usual tolerance in
crack-detection papers.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np

from structscan.pipeline import analyze

TOL_PX = 2


def main() -> None:
    root = Path(sys.argv[1])
    splits = ["test"] if "--test" in sys.argv else ["train", "test"]
    pairs = [(ip, next((root / f"{sp}_lab").glob(ip.stem + ".*")))
             for sp in splits for ip in sorted((root / f"{sp}_img").glob("*"))]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * TOL_PX + 1,) * 2)
    tp_p = n_p = tp_r = n_g = 0
    per_image, found, empty = [], 0, 0
    t0 = time.time()
    for ip, lp in pairs:
        img = cv2.imread(str(ip))
        gt = cv2.imread(str(lp), cv2.IMREAD_GRAYSCALE) > 127
        mask = analyze(img).mask
        if mask.shape != gt.shape:
            mask = cv2.resize(mask, gt.shape[::-1], interpolation=cv2.INTER_NEAREST)
        pred = mask > 0
        a = int((pred & (cv2.dilate(gt.astype(np.uint8), k) > 0)).sum())
        b = int((gt & (cv2.dilate(pred.astype(np.uint8), k) > 0)).sum())
        tp_p, n_p, tp_r, n_g = tp_p + a, n_p + int(pred.sum()), tp_r + b, n_g + int(gt.sum())
        p = a / pred.sum() if pred.sum() else 0.0
        r = b / gt.sum() if gt.sum() else 0.0
        per_image.append(0.0 if p + r == 0 else 2 * p * r / (p + r))
        found += int(b > 0.2 * gt.sum())
        empty += int(not pred.any())
    P, R = tp_p / max(n_p, 1), tp_r / max(n_g, 1)
    print(json.dumps({
        "images": len(pairs), "precision": round(P, 3), "recall": round(R, 3),
        "f1": round(2 * P * R / (P + R), 3) if P + R else 0.0,
        "median_image_f1": round(float(np.median(per_image)), 3),
        "crack_found_in": found, "nothing_found_in": empty,
        "seconds_per_photo": round((time.time() - t0) / max(len(pairs), 1), 3),
    }, indent=1))


if __name__ == "__main__":
    main()
