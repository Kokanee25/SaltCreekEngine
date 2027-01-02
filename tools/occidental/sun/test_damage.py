import tempfile
import unittest

import numpy as np

from damage import check_input, masks, slots
from walk import SHAPE, check_paths, check_transfer


def scene(*names):
    return dict(direction=[0,1,0],radiance=[1,1,1],
                members=[dict(id=name,kind="board",broken=False) for name in names])


class MemberBits(unittest.TestCase):
    def test_surviving_indices_do_not_shift(self):
        start = scene("z","a","b")
        ids = slots(start)
        self.assertEqual(ids,{"a":0,"b":1,"z":2})
        board,slot = scene("b","z"),scene("z")
        info = dict(removed=1,tags=[1])
        self.assertEqual(check_transfer(board,slot,info,ids.__getitem__),[1])
        with self.assertRaises(ValueError):
            check_transfer(board,slot,info,slots(board).__getitem__)

    def test_bad_inventory(self):
        with self.assertRaises(ValueError):
            slots(scene("x","x"))
        with self.assertRaises(ValueError):
            slots(scene(*map(str,range(7169))))

    def test_last_slot_and_transpose(self):
        data = np.zeros((224,14400),dtype="<u4")
        data[-1,7] = 1<<31
        with tempfile.TemporaryFile() as f:
            data.tofile(f)
            f.seek(0)
            names = masks(f,"exact")
        link = np.zeros((1,8),dtype=np.int32)
        link[0,0] = 8
        state = np.zeros((1,8,16))
        check_paths(state,link,names,[7166])
        with self.assertRaises(ValueError):
            check_paths(state,link,names,[7167])

    def test_wrong_receiver_and_warm_control(self):
        orig = np.zeros(SHAPE)
        frame = orig.copy()
        frame[1,1,11] = 1
        for mode in ("cold","hashed"):
            with self.assertRaises(ValueError):
                check_input(frame,orig,mode)
        frame[1,1,1] = 1
        with self.assertRaises(ValueError):
            check_input(frame,orig,"exact")
