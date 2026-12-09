"""Measurement accuracy on synthetic walls with cracks of exactly known width."""

import numpy as np
import pytest

from structscan import analyze

from .evaluate import match
from .synth import make_scene

WIDTHS = [0.5, 1.0, 2.0, 4.0, 8.0]


def _errors(scene):
    a = analyze(scene.image)
    assert a.scale.source == "aruco"
    matches = match(scene, a)
    assert all(m.measured_width_mm is not None for m in matches), "a crack was missed"
    return a, matches


@pytest.mark.parametrize("tilt", [0.0, 0.12])
def test_width_and_length_accuracy(tilt):
    scene = make_scene(WIDTHS, px_per_mm=8, tilt=tilt, seed=2 if tilt else 0)
    a, matches = _errors(scene)
    assert len(a.cracks) == len(WIDTHS), "false positives or merged cracks"
    for m in matches:
        assert abs(m.width_error_mm) <= max(0.15, 0.05 * m.true_width_mm), m
        assert abs(m.length_error_pct) <= 4.0, m


def test_scale_recovered_through_perspective():
    scene = make_scene(WIDTHS, px_per_mm=8, tilt=0.12, seed=2)
    a = analyze(scene.image)
    assert a.scale.homography is not None
    assert a.scale.warnings == [] or all(w.code != "NO_SCALE_REFERENCE" for w in a.scale.warnings)


def test_low_contrast_cracks():
    scene = make_scene([0.5, 1.0, 2.0, 4.0], px_per_mm=8, darkness=35, seed=4)
    _, matches = _errors(scene)
    for m in matches:
        assert abs(m.width_error_mm) <= max(0.15, 0.05 * m.true_width_mm), m


def test_thin_cracks_flagged_below_resolution():
    # 0.4 mm at 2.5 px/mm is one pixel: the photo cannot resolve it, and we must say so.
    scene = make_scene([0.4, 2.0], px_per_mm=2.5, seed=1)
    a = analyze(scene.image)
    thin = min(a.cracks, key=lambda c: c.width_max_px)
    assert a.resolution_limit_mm == pytest.approx(4.0 / a.px_per_mm, abs=0.01)
    assert a.below_resolution(thin)


def test_no_marker_means_no_millimetres():
    scene = make_scene([1.0, 2.0], with_marker=False, seed=5)
    a = analyze(scene.image)
    assert a.scale.source == "none"
    assert a.px_per_mm is None
    assert all(a.mm(c.width_max_px) is None for c in a.cracks)
    assert any(w.code == "NO_SCALE_REFERENCE" for w in a.scale.warnings)


def test_blank_wall_has_no_cracks():
    scene = make_scene([], px_per_mm=8, seed=9)
    a = analyze(scene.image)
    assert a.cracks == []


def test_coin_is_never_used_automatically():
    # A round object without a marker must not produce millimetres unless the user chose coin mode.
    import cv2
    scene = make_scene([2.0], with_marker=False, seed=6)
    cv2.circle(scene.image, (150, 150), 60, (60, 60, 60), -1)
    assert analyze(scene.image).scale.source == "none"


@pytest.mark.parametrize("quality", [92, 70, 50])
def test_robust_to_phone_jpeg_compression(quality):
    import cv2
    scene = make_scene([0.6, 3.6], px_per_mm=8, seed=3)
    ok, buf = cv2.imencode(".jpg", scene.image, [cv2.IMWRITE_JPEG_QUALITY, quality])
    scene.image = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    _, matches = _errors(scene)
    for m in matches:
        assert abs(m.width_error_mm) <= max(0.15, 0.05 * m.true_width_mm), m
        assert abs(m.length_error_pct) <= 6.0, m
