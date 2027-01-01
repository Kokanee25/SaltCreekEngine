import unittest
from compare import check, ORDER


class BarTests(unittest.TestCase):
    def setUp(self):
        self.data = dict(method="barware-v1",build=9079,members=7025,size=[1280,720],quick=False,
                         exposure=[.9,2.8],attachments=3,shots=[])
        for i,(key,mode) in enumerate(ORDER):
            self.data["shots"].append(dict(case=key,mode=mode,render_frame=i+1,view=key,fov=30,
                focus=.7,edits=2,pools=2,generation=1,broken=0,hour=12,exposure=[.9,2.8],
                triangles=[0,300,200,100,0,0,300][i],frame_ms=[1]*10,gpu_ms=[2]*10))

    def test_valid(self):
        check(self.data)

    def test_mismatch(self):
        for field,value in (("view","bad"),("focus",1),("generation",2),("triangles",90),
                            ("render_frame",1),("exposure",[1,2]),("hour",17),("gpu_ms",[])):
            self.setUp()
            self.data["shots"][1][field]=value
            with self.subTest(field=field), self.assertRaises(ValueError):
                check(self.data)

    def test_incomplete(self):
        self.data["shots"].pop()
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            check(self.data)

    def test_old_label(self):
        self.data["attachments"]=2
        with self.assertRaisesRegex(ValueError,"isolated"):
            check(self.data)
