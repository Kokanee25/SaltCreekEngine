"""The in-game reference must exit cleanly, even after the bridge replies."""
from io import StringIO
import unittest

from hear import extract_tape


class CaptureChecks(unittest.TestCase):
    good = 'EAR_TRACE abc\n[bridge] {"cmd":"quit","ok":true,"t":12}\n'

    def test_only_rows(self):
        out = StringIO()
        extract_tape(StringIO(self.good), out)
        self.assertEqual(out.getvalue(), 'abc\n')

    def test_reject_truncation_errors_and_leaks(self):
        for log in ["EAR_TRACE abc\n", self.good.split("\n", 1)[1]] + [
                self.good + msg for msg in (
                    "SCRIPT ERROR: bad callback",
                    "WARNING: 2 ObjectDB instances were leaked at exit",
                    "ERROR: 13 resources still in use at exit",
                    "[quit] still shutting down: ending the process (exit 0)")]:
            with self.subTest(log=log), self.assertRaises(ValueError):
                extract_tape(StringIO(log), StringIO())
