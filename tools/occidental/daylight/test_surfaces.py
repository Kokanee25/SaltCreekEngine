"""Negative controls for the fixed bar comparison."""
import unittest

from surfaces import MODES, check


class SurfaceTests(unittest.TestCase):
    def setUp(self):
        samples = [1.0] * 10
        self.data = dict(method="surfaces-v1", members=7025, build=9079, size=[1280, 720],
                         quick=False, exposure=[.9, 2.8], shots=[])
        for i, mode in enumerate(MODES):
            changes = {}
            if mode in ("both", "materials"):
                changes.update(timber=5, furniture=2, oak_batches=2, iron=1)
            if mode in ("both", "lighting"):
                changes.update(windows=3)
            self.data["shots"].append(dict(case="bar", view="fixed", fov=63, mode=mode,
                hour=12, broken=0, automatic=False, exposure=[.9, 2.8], generation=1, frame=10+i,
                gpu_ms=samples, frame_ms=samples, changes=changes, pools=0,
                edits=len(changes)))

    def test_matched(self):
        check(self.data)

    def test_mismatched_conditions(self):
        for key, value in (("view", "shift"), ("automatic", True), ("exposure", [1, 2.8]),
                           ("frame", 9), ("generation", 2), ("pools", 1), ("changes", {}),
                           ("gpu_ms", [0] * 10)):
            self.setUp()
            self.data["shots"][2][key] = value
            with self.subTest(field=key), self.assertRaises(ValueError):
                check(self.data)

    def test_leaked_edit(self):
        self.data["shots"][-1]["edits"] = 1
        with self.assertRaisesRegex(ValueError, "Undo"):
            check(self.data)

    def test_missing_wood_batch(self):
        for i in (1, 2):
            self.data["shots"][i]["changes"]["oak_batches"] = 0
        with self.assertRaisesRegex(ValueError, "isolated"):
            check(self.data)
