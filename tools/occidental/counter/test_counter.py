import unittest
import numpy as np
from review import check, check_arc, MODES, VIEWS
from wear import field


def sample():
    data = dict(method="counter-v1",build=9079,members=7025,attachments=3,
                software=False,quick=False,size=[1280,720],exposure=[.9,2.8],
                deck=dict(triangles=3468,mirror_size=[640,360],map_bytes=57322153,
                          reflected_parts=6,width=.84,length=3.14),shots=[],motion=[])
    for v in VIEWS:
        for m in (MODES if v in ("window","pair") else ("before","after")):
            data["shots"].append(dict(case=v,mode=m,view=v,focus=.5,edits=8,fov=30,flags=MODES[m],
                exposure=data["exposure"],hour=12,pools=0,broken=0,frame_ms=[11]*10,gpu_ms=[10]*10,
                mirror_draws=5 if MODES[m][-1] else 0))
    for j in range(66):
        on=j>=33
        data["motion"].append(dict(i=j%33,frame=j,mode="after" if on else "before",view=str(j%33),
            paused=False,exposure=data["exposure"],pools=0,fov=24,focus=.46,mirror=on,
            slab=on,original=not on,mirror_error=0.,gpu_ms=10))
    return data


class CounterTests(unittest.TestCase):
    def test_valid(self):
        check(sample())
        check_arc(sample())

    def test_controls(self):
        for field_name,value in [("mirror_draws",0),("focus",.1),("pools",1),("flags",MODES["dry"]),
                                 ("hour",13),("exposure",[.8,3.]),("gpu_ms",[float("nan")]*10)]:
            d=sample()
            d["shots"][1][field_name]=value
            with self.subTest(field=field_name), self.assertRaises(ValueError):
                check(d)

    def test_missing_reset(self):
        d=sample()
        d["shots"].pop(5)
        with self.assertRaises(ValueError):
            check(d)

    def test_motion(self):
        for field_name,value in [("view","moved"),("frame",1),("mirror_error",.012),("original",True),
                                 ("mirror",False),("paused",True),("fov",26)]:
            d=sample()
            d["motion"][44][field_name]=value
            with self.subTest(field=field_name), self.assertRaises(ValueError):
                check_arc(d)

    def test_finish(self):
        data=field(256)
        self.assertEqual(data.shape,(512,256,4))
        self.assertTrue(np.array_equal(data,field(256)))
        self.assertGreater(data[:,:,2].max(),128)
        self.assertGreater(data[:,:,3].max(),148)
        self.assertLess(data[:,:,3].min(),113)
