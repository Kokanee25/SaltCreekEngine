import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from fight_report import read_run
from fight_probe import instrument
from profile_report import samples
from gap_cases import positions


class FightChecks(unittest.TestCase):
    def fixture(self, missing=None, duplicate=False):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "fixture.zip"
        with ZipFile(path, "w") as z:
            z.writestr("manifest.json", json.dumps(dict(source="test", jobs=1, max_s=180,
                       command="run.py --wallclock --yardstick --fixes=all")))
            for style in ("hold", "push", "cover"):
                for seed in range(1, 5):
                    name = f"{style}-{seed}.json"
                    record = dict(variant="D", scenario="saloon_b", bodies="studio", hour="night",
                                  seed=1 if duplicate else seed, weapon="revolver", fixes="all",
                                  style=style, perf={"worst": [{}] * 8})
                    z.writestr("fights/" + name, json.dumps(record))
                    if name != missing:
                        z.writestr("yardstick/" + name, '{"ms": 10}')
        return path

    def test_matrix(self):
        _, fights, yards = read_run(self.fixture())
        self.assertEqual((len(fights), len(yards)), (12, 12))

    def test_missing_yardstick(self):
        with self.assertRaises(KeyError):
            read_run(self.fixture(missing="hold-3.json"))

    def test_duplicate(self):
        with self.assertRaises(ValueError):
            read_run(self.fixture(duplicate=True))

    def test_rejected_pair(self):
        record = {"matched": False, "calls": [2, 2]}
        with self.assertRaisesRegex(ValueError, "disagreement"):
            samples("GAP_PAIR " + json.dumps(record))

    def test_rejected_missing_probes(self):
        with self.assertRaisesRegex(ValueError, "Missing profiler"):
            samples("No measurements")

    def test_separate_live_and_staged(self):
        pair = dict(matched=True, calls=[2, 2], us=[[3, 3, 3], [1, 1, 1]])
        lines = ['FIGHT_PROFILE {"t":1}', 'SURFACE_PAIR ' + json.dumps(pair)]
        for after in (True, False):
            lines.append("GAP_PAIR " + json.dumps(dict(pair, reconstructed=after)))
        _, groups = samples("\n".join(lines))
        self.assertEqual(set(groups), {"surface", "live", "reconstructed"})

    def test_incomplete_surface_comparison(self):
        with self.assertRaisesRegex(ValueError, "Incomplete pair"):
            samples('SURFACE_PAIR {"us":[[1],[1]],"matched":true}')

    def test_nearest_sample(self):
        frames = [{"t": t, "top": {"player": ms}} for t, ms in [(1.4, 41), (1, 20)]]
        track = [{"t": 1.0, "you": [1, 1, True]}, {"t": 1.5, "you": [2, 3, False]}]
        fight = dict(style="cover", seed=1, perf={"worst": frames}, track=track)
        self.assertEqual(positions([fight]), [[2, 3]])

    def test_shutdown_diagnostics(self):
        profile = 'FIGHT_PROFILE {"t":1}\n'
        ack = '[bridge] {"cmd":"quit","ok":true,"t":2}\n'
        leak = 'ERROR: 13 resources still in use at exit'
        with self.assertWarnsRegex(RuntimeWarning, "resources still in use"):
            samples(profile + ack + leak)
        with self.assertRaisesRegex(ValueError, "resources still in use"):
            samples(profile + leak)
        with self.assertRaisesRegex(ValueError, "SCRIPT ERROR"):
            samples(profile + ack + "SCRIPT ERROR: failed")

    def test_nested(self):
        source = ["\tfirst()\n", "\tsecond()\n"]
        code = instrument(source.copy(), {"outer": (1, 2), "inner": (2, 2)})
        self.assertLess(code.index("lab_inner :="), code.index("second()"))
        self.assertLess(code.index("lab_detail_inner"), code.index("lab_detail_outer"))


if __name__ == "__main__":
    unittest.main()
