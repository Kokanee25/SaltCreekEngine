from pathlib import Path
import tempfile
import unittest

import numpy as np

import review as lab


def fixture():
    d = dict(quick=True, size=[768,432], build=9079, members=7025, method="sun-v1",
             software=False, exposure=[.9,2.8], scenes={}, shots=[])
    for name,hour in lab.CASES.items():
        d["scenes"][name] = dict(paths=128, direction=[.8,.6,0], energy=[1,.9,.8])
        for mode,i in zip(lab.MODES,[0,1,2,3,0]):
            d["shots"].append(dict(case=name, mode=mode, mode_id=i, pools=0, hour=hour,
                view="camera", fov=73., exposure=[.9,2.8], phase=1, broken=0, edits=0,
                frame_ms=[2.,3.], gpu_ms=[2.,2.]))
    return d


def plank(name):
    return dict(id=name, kind="board", size=[.02,3,1.5], broken=False,
                transform=dict(p=[12.7,2.5,6.15],q=[0,0,0,1]))


class Solar(unittest.TestCase):
    def test_match(self):
        self.assertEqual(len(lab.verify(fixture())),30)
        d = fixture()
        d["exposure"] = [0.,0.]
        with self.assertRaises(ValueError):
            lab.verify(d)
        for k,v in (("exposure",[1,2.8]),("phase",2),("hour",12.),("mode_id",0),
                    ("gpu_ms",[]),("view","new"),("fov",60.),("broken",1)):
            d = fixture()
            d["shots"][3][k] = v
            with self.assertRaises(ValueError, msg=k):
                lab.verify(d)
        d = fixture()
        d["scenes"]["slot"]["direction"] = [.6,.8,0]
        with self.assertRaises(ValueError):
            lab.verify(d)
        d = fixture()
        d["shots"].pop()
        with self.assertRaises(ValueError):
            lab.verify(d)

    def test_opening_and_ids(self):
        inner = plank(lab.INNER)
        s = dict(direction=[.8,.6,0], members=[inner], missing=[lab.OUTER])
        intact = {lab.OUTER, lab.INNER}
        lab.damage("board",s,intact)
        with self.assertRaises(ValueError):
            lab.damage("slot",s,intact)
        self.assertEqual(lab.aperture(s),0)
        inner["kind"] = "glass"
        self.assertEqual(lab.aperture(s),1)
        s.update(members=[],missing=list(intact))
        lab.damage("slot",s,intact)
        with self.assertRaises(ValueError):
            lab.damage("breach",s,intact)

    def test_matched_points(self):
        with tempfile.TemporaryDirectory() as path:
            folder = Path(path)
            v = np.zeros((2,16),dtype="<f4")
            v[0,3] = v[0,5] = 1
            v[0,8:11] = .02
            v.tofile(folder/"samples.bin")
            v[0,12:15] = .03
            v.tofile(folder/"traced.bin")
            s,_ = lab.read_samples(folder,[16,8])
            self.assertEqual(s["coverage"],.5)
            self.assertEqual(s["regions"]["room"]["count"],1)
            self.assertAlmostEqual(s["mae"],.01)
            self.assertAlmostEqual(s["bias"],-.01)
            v[0,0] = 1
            v.tofile(folder/"traced.bin")
            with self.assertRaises(ValueError):
                lab.read_samples(folder,[16,8])
