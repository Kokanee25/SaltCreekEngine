import unittest
import numpy as np
from review import check, controls, counter, WEIGHTS


def sample():
    data = dict(method="irradiance-v1", build=9079, members=7025, attachments=3,
                software=False, quick=False, size=[1280,720], exposure=[.9,2.8],
                deck=dict(triangles=3468, mirror_size=[640,360], map_bytes=57322153,
                          reflected_parts=6, width=.84, length=3.14), shots=[], motion=[],
                initial=dict(probes=22880, rays=512, atlas_bytes=732160),
                field=dict(generation=1, retraced=22880, valid=19177, checked_values=274560,
                           atlas_error=.0004, sky_fraction=.044, green_bounce=.005, applied_frames=700))

    def common(mode, frame):
        return dict(mode=mode, exposure=data["exposure"], generation=1, field_frame=frame,
                    weights=WEIGHTS[mode], receivers=0 if mode in ("before","reset") else 7, pools=0)

    for v in counter.VIEWS:
        for m in (WEIGHTS if v in ("window","pair") else ("before","after")):
            data["shots"].append(dict(case=v, view=v, focus=.5, edits=8, fov=30, flags=counter.MODES["after"],
                hour=12, broken=0, frame_ms=[11]*10, gpu_ms=[10]*10, mirror_draws=5, viewport_draws=302,
                **common(m, 24*(len(data["shots"])+1))))
    for j in range(66):
        data["motion"].append(dict(i=j%33, frame=j, view=str(j%33), paused=False, fov=24,
            focus=.46, mirror=True, slab=True, original=False, mirror_error=0., gpu_ms=10,
            **common("after" if j>=33 else "before", j+550)))
    return data


class ReceiverTests(unittest.TestCase):
    def test_valid(self):
        check(sample())

    def test_invalid(self):
        for section, key, value in [
            ("field", "atlas_error", .1), ("field", "retraced", 50), ("field", "valid", 0),
            ("initial", "rays", 256), ("shots", "receivers", 6), ("shots", "weights", [0,0,0]),
            ("shots", "field_frame", 527),
            ("shots", "exposure", [1,3]), ("shots","mirror_draws",0), ("shots","viewport_draws",300),
            ("motion", "generation", 2), ("motion", "view", "other"), ("motion", "field_frame", 1),
            ("motion", "original", True), ("motion","mirror",False),
        ]:
            data = sample()
            row = data[section]
            if isinstance(row, list):
                row = row[-1]
            row[key] = value
            with self.subTest(section=section, key=key), self.assertRaises(ValueError):
                check(data)

    def test_controls(self):
        values = dict(before=10, zero=10, reset=10, sky=16, bounce=12, after=18, open=20)
        def read(key):
            return np.broadcast_to(values[key.split("-")[1]], (720,1280,3))
        controls(read, {})
        for key in ("sky","bounce","reset","zero","open"):
            old, values[key] = values[key], 18
            with self.subTest(key=key), self.assertRaises(ValueError):
                controls(read, {})
            values[key] = old
