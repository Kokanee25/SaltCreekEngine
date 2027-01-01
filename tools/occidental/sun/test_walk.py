import unittest
import numpy as np

from walk import history_check, SHAPE


class TemporalTest(unittest.TestCase):
    def setUp(self):
        self.a = np.zeros(SHAPE,dtype=np.float32)
        self.p = self.a[45,80]
        self.p[:4] = [0,0,-3,1]
        self.p[6:8] = [1,1]
        self.p[8:11] = .02
        self.p[12:] = [.02,.02,.02,16]
        self.pose = np.eye(4).flatten().tolist()+[1,.7,.1,50]
        self.b = self.a.copy()
        self.b[45,80,7] = 0
        self.b[45,80,15] = 1

    def link(self):
        self.old = self.b.copy()
        self.old[45,80,12:15] = .04
        self.b[45,80,12:] = [.03,.03,.03,2]
        self.p[7] = 2
        self.b[45,80,11] = self.p[11] = 45*160+81

    def test_fresh_rejects_old_light(self):
        history_check(self.a,self.b,None,None)
        self.b[45,80,12] += .01
        with self.assertRaises(ValueError):
            history_check(self.a,self.b,None,None)

    def test_matches_and_cuts(self):
        self.link()
        _,used,_ = history_check(self.a,self.b,self.old,self.pose)
        self.assertEqual(used.sum(),1)
        with self.assertRaises(ValueError):
            history_check(self.a,self.b,None,None)
        self.old[45,80,15] = 8
        self.p[7] = self.b[45,80,15] = 8
        self.b[45,80,12:15] = .0375
        history_check(self.a,self.b,self.old,self.pose)

    def test_rejects_mismatch(self):
        self.link()
        for col,value in [(0,.25),(2,-3.02),(3,0),(6,-1),(15,3),(12,.09)]:
            old = self.old.copy()
            old[45,80,col] = value
            with self.assertRaises(ValueError):
                history_check(self.a,self.b,old,self.pose)
        self.pose[12] = 1
        with self.assertRaises(ValueError):
            history_check(self.a,self.b,self.old,self.pose)
