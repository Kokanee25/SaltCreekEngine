"""Check the native contact bridge against a pinned two-slab Godot recording."""
import argparse
import csv
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
TOLERANCE_J = 0.05
PROJECT = """config_version=5
[physics]
3d/physics_engine="Jolt Physics"
common/physics_ticks_per_second=60
jolt_physics_3d/simulation/velocity_steps=20
jolt_physics_3d/simulation/position_steps=8
[rendering]
renderer/rendering_method="gl_compatibility"
"""


def capture(godot, project, args):
    result = subprocess.run(
        [godot, "--headless", "--path", project, "--script", "contact_pair.gd",
         "--fixed-fps", "60", "--quit-after", "65", "--log-file", project / "run.log",
         "--", *args],
        capture_output=True, text=True, timeout=20, check=True,
        env=dict(os.environ, APPDATA=str(project), LOCALAPPDATA=str(project),
                 XDG_DATA_HOME=str(project), XDG_CACHE_HOME=str(project),
                 XDG_CONFIG_HOME=str(project)))
    rows = [line[5:] for line in result.stdout.splitlines() if line.startswith("PAIR ")]
    if len(rows) != 1 or "SCRIPT ERROR" in result.stderr:
        raise RuntimeError(f"Invalid Godot result for {args}: {result.stderr}")
    return json.loads(rows[0])


def compare(exe, godot=None, trials=1, default_workers=False):
    # Use a separate process per drop, so no dynamic tree or contact cache
    # survives from an earlier trial. Only the four input parameters go in.
    with (HERE / "contact_pair.csv").open(newline="") as src:
        rows = list(csv.reader(src))[1:]
    if len(rows) != 19 or len({tuple(r[:4]) for r in rows}) != len(rows):
        raise ValueError("Incomplete or duplicate contact cases")
    env = os.environ.copy()
    env["LD_LIBRARY_PATH"] = str(exe.parent) + os.pathsep + env.get("LD_LIBRARY_PATH", "")
    failures = 0
    worst = 0.0
    with tempfile.TemporaryDirectory() as tmp:
        project = Path(tmp)
        if godot:
            cfg = PROJECT
            if not default_workers:
                cfg += "\n[threading]\nworker_pool/max_threads=1\n"
            (project / "project.godot").write_text(cfg)
            shutil.copyfile(HERE / "contact_pair.gd", project / "contact_pair.gd")
        for row in rows:
            args = row[:4]
            for trial in range(trials):
                tick, left, right = map(int, row[4:7])
                reference = list(map(float, row[7:]))
                counts = [left, right]
                if godot:
                    tick, counts, reference = capture(godot, project, args)
                actual, energy = json.loads(subprocess.check_output(
                    [exe, "--control", "pair", *args], env=env, timeout=15, text=True))
                if len(energy) != 2 or len(reference) != 2 or not all(
                        math.isfinite(x) and x >= 0 for x in energy + reference):
                    raise ValueError("Invalid impact energy")
                error = max(abs(a - b) for a, b in zip(reference, energy))
                worst = max(worst, error)
                if (actual != tick or error > TOLERANCE_J
                        or [j > 0 for j in energy] != [n > 0 for n in counts]
                        or [j > 250 for j in energy] != [j > 250 for j in reference]):
                    failures += 1
                    print(f"Drop {args} trial {trial + 1} Godot {tick, counts, reference} native {actual, energy}")
    total = trials * len(rows)
    print(f"Paired slab drops {total - failures}/{total} matched, worst error {worst:.5f} J")
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("host", type=Path)
    parser.add_argument("--godot", type=Path, help="Run Godot 4.7.2 instead of using the recorded values")
    parser.add_argument("--trials", type=int, default=1)
    parser.add_argument("--default-workers", action="store_true")
    opts = parser.parse_args()
    if opts.trials < 1 or (opts.default_workers and not opts.godot):
        parser.error("Use positive trials and specify --godot with --default-workers")
    compare(opts.host.resolve(), opts.godot and opts.godot.resolve(), opts.trials, opts.default_workers)
