"""Run with python -m unittest discover -s tools/occidental/daylight."""
import copy
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from review import compare, validate


def report():
    shots = []
    for key in ["bar", "wall", "breach"]:
        for mode in ["A", "B", "dense", "reset"]:
            opened = key == "breach"
            shot = dict(case=key, mode=mode, view="bar" if key=="bar" else "side",
                        hour=12, fov=63, broken=41 if opened else 0, edits=0,
                        pools=0, gpu_ms=[10]*10)
            if mode in ("B", "dense"):
                shot["field"] = dict(samples=64 if mode=="B" else 512,
                                     probes=22880, valid=19000, applied_frames=10, green_bounce=.01,
                                     solid_cells=1000-int(opened),patch_count=27,
                                     patch_sky=.2 if opened else .02)
            shots.append(shot)
    return dict(build=9079, members=7025, exposure=[.9,2.8], quick=False,
                method="daylight-v1", size=[1280,720], shots=shots)


def sample(path, _size):
    return np.full((9,16),float(path.stem.endswith(("-B","-dense")))), {}


class ReviewTests(unittest.TestCase):
    def test_uniform_shift_is_bias_only(self):
        base = np.zeros((9,16))
        self.assertEqual(compare(base,base-1),dict(mae=1.,bias=-1.,spatial=0.))

    @patch("review.measure",side_effect=sample)
    def test_matched(self, _measure):
        scores = validate(Path("."),report())
        self.assertEqual(scores["bar"]["sampling"]["mae"],0.)
        self.assertEqual(scores["bar"]["change"]["mae"],1.)

    @patch("review.measure",side_effect=sample)
    def test_damaged_inputs(self, _measure):
        for field,value in [("view","moved"),("pools",1),("hour",15),("broken",0),("gpu_ms",[])]:
            data = report()
            data["shots"][9][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                validate(Path("."),data)
        data = report()
        for field,value in [("solid_cells",1000),("samples",0),("patch_sky",.01),
                            ("patch_count",0),("valid",0),("applied_frames",0)]:
            bad = copy.deepcopy(data)
            bad["shots"][9]["field"][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                validate(Path("."),bad)
        data["shots"].pop()
        with self.assertRaises(ValueError):
            validate(Path("."),data)
