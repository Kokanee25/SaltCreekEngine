import contextlib
import io
import unittest

from cut_replay import check_log, report


class CutChecks(unittest.TestCase):
    def test_capture_must_finish_and_match_count(self):
        line = 'CUT_CAPTURE 2 13\n'
        done = '[bridge] {"cmd":"quit","ok":true,"t":15}\n'
        check_log(line + done, 1)
        for log in (line, done, line + line + done, "SCRIPT ERROR: missing mesh\n" + line + done):
            with self.assertRaises(ValueError):
                check_log(log, 1)

    def test_budget_is_strict_and_per_surface(self):
        def row(times):
            return {"cpu": [[3000, 3000, 3000], [700, 700, 700]], "us": [[4000, 5000, 6000], times], "out": 400, "layer": False, "hits": 1}
        with contextlib.redirect_stdout(io.StringIO()):
            fast = row([3010, 2999, 3000])
            self.assertTrue(report([fast], 1))
            self.assertFalse(report([fast, row([3000, 3300, 3400])], 2))
            with self.assertRaises(ValueError):
                report([fast], 2)
            with self.assertRaises(ValueError):
                report([row([1000])], 1)
