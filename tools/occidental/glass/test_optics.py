import unittest
import numpy as np
from optics import check, flags, wood_blocks, EXTRAS, VIEWS


def fixture():
    data = dict(method="barware-v2",members=7025,build=9079,attachments=3,
                software=False,window=[640,360],size=[1280,720],quick=False,
                probe=dict(peaks=[1]*6,size=256,bytes=3145716,elapsed_ms=1,energy=[.1]*3),
                exposure=[.9,2.8],shots=[],motion=[])
    for v in VIEWS:
        for mode in ("before","after",*EXTRAS.get(v,())):
            data["shots"].append(dict(case=v,mode=mode,view=v,flags=flags(mode),
                pools=0,broken=0,hour=12,exposure=data["exposure"],triangles=24816,
                focus=.4,fov=30,edits=3,frame_ms=[12]*10,gpu_ms=[10]*10))
    for mode in ("before","after"):
        for i in range(33):
            data["motion"].append(dict(i=i,mode=mode,flags=flags(mode),view=str(i),
                paused=False,pools=0,exposure=data["exposure"],focus=.46,fov=24,
                gpu_ms=10,frame=len(data["motion"])+1))
    return data


class OpticsTests(unittest.TestCase):
    def test_paired(self):
        check(fixture())

    def test_incomplete_probe(self):
        data = fixture()
        data["probe"]["peaks"].pop()
        with self.assertRaisesRegex(ValueError,"room"):
            check(data)

    def test_static_controls(self):
        for k,v in [("flags",flags("bare")),("pools",2),("triangles",0),("view","moved"),
                    ("focus",.9),("exposure",[.9,3.1]),("gpu_ms",[0]*10)]:
            with self.subTest(field=k), self.assertRaises(ValueError):
                data = fixture()
                data["shots"][1][k] = v
                check(data)

    def test_arc_must_move_and_match(self):
        for k,v in [("paused",True),("view","shift"),("frame",1),("flags",flags("matte")),
                    ("i",13),("pools",1),("fov",25),("gpu_ms",float("nan"))]:
            with self.subTest(field=k), self.assertRaises(ValueError):
                data = fixture()
                data["motion"][35][k] = v
                check(data)
        data = fixture()
        for r in data["motion"]:
            r["view"] = "static"
        with self.assertRaisesRegex(ValueError,"arc"):
            check(data)

    def test_separate_contact_and_focus(self):
        self.assertTrue(flags("shadow")["contacts"])
        self.assertFalse(flags("shadow")["projected"])
        self.assertTrue(flags("after")["projected"])
        self.assertFalse(flags("bare")["contacts"])

    def test_bright_specks_are_not_a_shadow(self):
        d = np.zeros((720,1280))
        d[::20,::20] = 255
        d[:200] = 255
        self.assertEqual(wood_blocks(d,d*0),0)
        d[400:460,800:840] = 12
        self.assertEqual(wood_blocks(d,d*0),6)
        self.assertEqual(wood_blocks(d,d),0)
        self.assertEqual(wood_blocks(-d,d*0),0)
        self.assertEqual(wood_blocks(d,d*0,local=True),0)
        d[460:520,320:360] = 12
        self.assertEqual(wood_blocks(d,d*0,local=True),6)
