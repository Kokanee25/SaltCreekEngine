"""Time and validate the surface subdivisions from a private fight capture."""
import argparse
import json
from pathlib import Path
from statistics import median
import subprocess
import tempfile
from fight_probe import REV, SKIN, install_extension

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("western", type=Path)
    parser.add_argument("batches", type=Path)
    parser.add_argument("--godot", default="godot")
    args = parser.parse_args()
    source = subprocess.check_output(["git", "-C", args.western, "show", f"{REV}:{SKIN}"],
                                     text=True).splitlines(True)
    code = (HERE / "split_bench.gd.in").read_text() + source[16] + "".join(source[303:399])
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "project.godot").write_text("config_version=5\n")
        (root / "run.gd").write_text(code)
        (root / ".godot").mkdir()
        (root / ".godot/extension_list.cfg").write_text("res://lab.gdextension\n")
        install_extension(root)
        run = subprocess.run([args.godot, "--headless", "--path", root, "--script", "run.gd",
                              "--", args.batches.resolve()], stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True, timeout=180)
        if run.returncode or "ERROR" in run.stdout:
            raise SystemExit(run.stdout[-2000:])
    rows = [json.loads(line[6:]) for line in run.stdout.splitlines() if line.startswith("BATCH ")]
    count = len(list(args.batches.glob("*.bin")))
    if not count or len(rows) != count or f"PASS batches {count}" not in run.stdout:
        raise ValueError("Incomplete capture replay")
    for key in ("planes", "vertices", "indices", "channels"):
        print(key, sum(row[key] for row in rows))
    best = [[min(arm) / 1000 for arm in row["us"]] for row in rows]
    slowest = max(range(count), key=lambda i: best[i][0])
    print("matched", count, "slowest Western batch, same input (us)", rows[slowest]["us"])
    for arm, label in enumerate(("Western", "Rust")):
        samples = [pair[arm] for pair in best]
        print(label, "median best ms", median(samples), "total best ms", round(sum(samples), 3),
              "peak best ms", max(samples))


if __name__ == "__main__":
    main()
