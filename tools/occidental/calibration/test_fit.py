import unittest
import numpy as np
from fit import gather, gains, metrics
from review import bindings, BASE, KINDS, GAINS


class TestFit(unittest.TestCase):
    def test_interpolation_and_direction(self):
        atlas = np.zeros((4,44,20,26,4))
        atlas[0,...,3] = 1.
        atlas[0,3,1,2,:3] = 8.
        atlas[1,...,:3] = .2
        atlas[3,...,1] = 1.
        atlas[3,...,3] = 1.
        pos = np.array([[1.5,.88,2.]])
        value = gather(atlas,pos,np.array([[0.,1.,0.]]))
        np.testing.assert_allclose(value[0,0],1.)
        np.testing.assert_allclose(value[0,1],.53)
        atlas[0,...,3] = 0.
        np.testing.assert_array_equal(gather(atlas,pos,np.array([[0.,1.,0.]])),0.)

    def test_reserved_points_do_not_change_fit(self):
        probes = np.ones((4,2,3))
        train = np.array([True,False,True,False])
        truth = probes * np.array([[2.],[3.]])
        truth[~train] *= 1000
        np.testing.assert_allclose(gains(probes,truth,train),[2,3])
        with self.assertRaises(ValueError):
            gains(probes*0,truth,train)

    def test_stops_and_signed_bias(self):
        truth = np.ones((2,3))
        result = metrics(truth*np.array([[2.],[.5]]),truth)
        self.assertAlmostEqual(result["stops"],1)
        self.assertAlmostEqual(result["bias"],0)

    def test_only_two_fitted_surfaces(self):
        row = dict(receivers=7,settings={k:GAINS.get(k,BASE) for k in KINDS},mode="after")
        bindings(row)
        for k in KINDS:
            changed = row["settings"] | {k:[1,1,1]}
            with self.subTest(kind=k), self.assertRaises(ValueError):
                bindings(dict(row,settings=changed))
