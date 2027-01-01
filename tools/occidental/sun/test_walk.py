import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import numpy as np

from walk import history_check, SHAPE, check_paths, check_transfer, tag_for, restore_release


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

    def test_adaptive_budget(self):
        with self.assertRaises(ValueError):
            history_check(self.a,self.b,None,None,True)
        self.p[15] = 64
        history_check(self.a,self.b,None,None,True)
        self.link()
        with self.assertRaises(ValueError):
            history_check(self.a,self.b,self.old,self.pose,True)
        self.p[15] = 16
        history_check(self.a,self.b,self.old,self.pose,True)

    def test_dependency_bits(self):
        self.link()
        masks = np.zeros((14400,32),np.uint32)
        links = self.a[...,11].astype(int)
        masks[45*160+80,31] = 1<<31
        check_paths(self.b,links,masks,[1022])
        with self.assertRaises(ValueError):
            check_paths(self.b,links,masks,[1023])
        self.b[45,80,7] = links[45,80]
        links[45,80] = 0
        self.assertEqual(check_paths(self.b,links,masks,[1023]).sum(),1)
        with self.assertRaises(ValueError):
            check_paths(self.b,links,masks,[1])
        with self.assertRaises(ValueError):
            check_paths(self.b,links)

    def test_transfer_requires_only_removals(self):
        a = dict(id="siding",kind="board",broken=False)
        b = dict(a,id="lining")
        old = dict(members=[a,b],direction=[0,1,0],radiance=[1,1,1])
        new = dict(old,members=[b])
        info = dict(removed=1,tags=[tag_for("siding")])
        self.assertEqual(check_transfer(old,new,info),info["tags"])
        for change in [dict(direction=[1,0,0]),dict(members=[dict(b,size=2)]),
                       dict(members=[b,dict(a,id="new")])]:
            with self.assertRaises(ValueError):
                check_transfer(old,dict(new,**change),info)

    def test_restore_only_new_breaks(self):
        with tempfile.TemporaryDirectory() as root:
            for key,members,missing in [("board",["lining","other","stud"],["siding"]),
                                        ("slot",["stud"],["siding","lining"])]:
                folder = Path(root)/key
                folder.mkdir()
                scene = dict(members=[dict(id=k) for k in members],missing=missing)
                (folder/"scene.json").write_text(json.dumps(scene))
            with patch("walk.solve") as solve:
                restore_release(folder,"slot",None,self.a)
                restored = json.loads(solve.call_args.args[1])
                self.assertEqual(restored["missing"],["siding"])
                self.assertEqual([m["id"] for m in restored["members"]],["stud","lining"])
