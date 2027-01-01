"""Negative controls for the live light field and motion check."""
import unittest

import numpy as np

from motion import check_trace, check_fields, regions, PROBES, SCENES


class MotionTests(unittest.TestCase):
    def setUp(self):
        self.report = dict(quick=True, path=[
            dict(leg=leg, step=i+1, frame=j*8+i, metres=.0001, axis_error=.0002)
            for j, leg in enumerate(("bar", "wall")) for i in range(6)],
            changes=[dict(case=case, members=n, delay_frames=1, bytes=2208)
                     for case, n in (("board", 1), ("breach", 40))])
        self.rows = {(key, "B"): dict(field=dict(
            generation=max(1, i-1), retraced=PROBES if i < 3 else 300, valid=18000,
            patch_count=27, patch_sky=.13 if key == "breach" else .021, green_bounce=.004),
            control=dict(match=True, solid_cells=100-i))
            for i, key in enumerate(SCENES)}
        self.rows["bar", "lab1"] = dict(control=dict(match=True, solid_cells=100))

    def test_complete(self):
        check_trace(self.report)
        check_fields(self.rows)

    def test_local_change(self):
        tiles = {k+"-"+m: np.zeros((9, 16)) for k in ("bar", "wall") for m in ("A", "B")}
        tiles["bar-B"][2, 5:7] = -.5
        result = regions(tiles)
        self.assertEqual(result["bar"]["gallery"], -.5)
        self.assertEqual(result["bar"]["floor"], 0)
        self.assertEqual(result["wall"]["left window"], 0)

    def test_stuck_camera(self):
        self.report["path"][4]["metres"] = .14
        with self.assertRaisesRegex(ValueError, "pose"):
            check_trace(self.report)

    def test_late_patch(self):
        self.report["changes"][0]["delay_frames"] = 2
        with self.assertRaisesRegex(ValueError, "Late"):
            check_trace(self.report)

    def test_stale_light(self):
        self.rows["board", "B"]["control"]["match"] = False
        with self.assertRaisesRegex(ValueError, "differs"):
            check_fields(self.rows)

    def test_full_retrace(self):
        self.rows["breach", "B"]["field"]["retraced"] = PROBES
        with self.assertRaisesRegex(ValueError, "partial"):
            check_fields(self.rows)

    def test_blocked_opening(self):
        self.rows["breach", "B"]["field"]["patch_sky"] = .021
        with self.assertRaisesRegex(ValueError, "visibility"):
            check_fields(self.rows)

    def test_no_newly_exposed_cells(self):
        self.rows["board", "B"]["control"]["solid_cells"] = 100
        with self.assertRaisesRegex(ValueError, "exposed"):
            check_fields(self.rows)
