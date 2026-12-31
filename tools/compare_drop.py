"""Compare all 181 observations of each public control to Godot/Jolt."""
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
godot, exe = (Path(a).resolve() for a in sys.argv[1:])
env = dict(os.environ)
env["LD_LIBRARY_PATH"] = str(exe.parent) + os.pathsep + env.get("LD_LIBRARY_PATH", "")


def compare(case):
    native = json.loads(subprocess.check_output([str(exe), "--control", case], env=env))
    with tempfile.TemporaryDirectory() as temp:
        out = Path(temp) / "drop.json"
        subprocess.run([str(godot), "--headless", "--path", str(root / "physics/control"),
                        "--fixed-fps", "60", "--script", "res://drop.gd", "--", str(out), case],
                       check=True, timeout=45)
        reference = json.loads(out.read_text())

    assert len(reference) == len(native) == 181
    maxima = [0.0] * 3
    for tick, (a, b) in enumerate(zip(reference, native)):
        assert a[0] == b[0] == tick
        assert a[4] == b[4], (case, "sleep", tick)
        for i in [1, 2, 3]:
            delta = math.dist(a[i], b[i])
            if i == 3:
                delta = min(delta, math.dist(a[i], [-v for v in b[i]]))
            assert math.isfinite(delta)
            maxima[i-1] = max(maxima[i-1], delta)
    print(case, "181 observations. First sleep", next((t[0] for t in native if t[4]), None))
    print("Maximum position, linear velocity and quaternion differences", maxima)
    assert max(maxima) < 0.0001


for scenario in ("drop", "buried", "below"):
    compare(scenario)
