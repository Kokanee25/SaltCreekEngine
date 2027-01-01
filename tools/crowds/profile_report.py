"""Read local fight logs. Paired calls deliberately inflate the frame timer."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
from statistics import median
import runpy
import re
import warnings


def samples(log):
    rows, pairs = [], defaultdict(list)
    quit_ack = False
    for line in log.splitlines():
        if line.startswith('[bridge] {"cmd":"quit","ok":true,'):
            quit_ack = True
        if quit_ack and re.match(r"(ERROR: \d+ resources still in use at exit|WARNING: \d+ ObjectDB instances were leaked at exit)", line):
            warnings.warn(line, RuntimeWarning)
            continue
        if line.startswith(("SCRIPT ERROR:", "ERROR:")):
            raise ValueError(line[:150])
        if line.startswith("FIGHT_PROFILE "):
            row = json.loads(line.partition(" ")[2])
            rows.append({k.removeprefix("lab_detail_"): v for k, v in row.items()})
        elif line.startswith(("GAP_PAIR ", "SURFACE_PAIR ")):
            row = json.loads(line.partition(" ")[2])
            gap = line.startswith("GAP_PAIR ")
            if not row["matched"] or (gap and row["calls"][0] != row["calls"][1]):
                raise ValueError(f"Output or query disagreement: {row}")
            if len(row["us"]) != 2 or any(len(times) != 3 for times in row["us"]):
                raise ValueError("Incomplete pair")
            group = "surface"
            if gap:
                group = "reconstructed" if row["reconstructed"] else "live"
            pairs[group].append(row)
    if not rows:
        raise ValueError("Missing profiler output")
    return rows, pairs


def paired(group, pairs):
    best = [[min(times) / 1000 for times in pair["us"]] for pair in pairs]
    print(group, "all matched", len(pairs))
    if group != "surface":
        print("routes", sum(p["legs"] > 0 for p in pairs),
              "calls per arm", sum(p["calls"][0] for p in pairs),
              "overlap reads", [sum(p["reads"][a] for p in pairs) for a in (0, 1)])
    print("candidate faster", sum(b < a for a, b in best))
    slowest = max(range(len(best)), key=lambda i: best[i][0])
    print("slowest Western case, same input (us)", pairs[slowest]["us"])
    for arm, label in enumerate(("Western", "Rust" if group == "surface" else "reuse")):
        print(label, "median best ms", median(t[arm] for t in best),
              "total best ms", round(sum(t[arm] for t in best), 3),
              "peak best ms", max(t[arm] for t in best))


def summary(folder, required, game_ms=None):
    paths = sorted((folder / "logs").glob("*.log"))
    if not paths:
        raise ValueError("Missing logs")
    for path in paths:
        result = json.loads((folder / "fights" / (path.stem + ".json")).read_text())
        rows, groups = samples(path.read_text(encoding="utf8"))
        print(folder.name, path.stem, result["length_s"], "seconds", result["ending"])
        for name in required:
            if name not in groups:
                raise ValueError(f"Missing {name} pairs")
        for group, pairs in groups.items():
            paired(group, pairs)
            if group == "reconstructed":
                blocked = [p for p in pairs if not p["legs"]]
                if blocked:
                    counts = [p["calls"][0] for p in blocked]
                    print("blocked searches, checks per arm", min(counts), "to", max(counts))
                    paired("blocked", blocked)
        if "surface" in groups or "live" in groups:
            print("Extra calls inside measured frames. Excluding fight timings.")
            continue
        if game_ms:
            worst = max(result["perf"]["worst"], key=game_ms)
            yard = json.loads((folder / "yardstick" / (path.stem + ".json")).read_text())
            print("yardstick", yard["ms"], "worst game ms", round(game_ms(worst), 2),
                  "at", worst["t"], "top timers", worst["top"])
        for group in ("player", "ballistics", "voxels"):
            peak = max(rows, key=lambda r: r.get(group, 0))
            print(group, {k: round(v, 3) for k, v in peak.items() if v >= 0.05 or k == "t"})
        for row in rows:
            if row.get("gap", 0) + row.get("retry", 0) > 0:
                print("search", {k: round(row.get(k, 0), 3)
                                 for k in ("t", "player", "gap", "retry", "touch", "sweeps")})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs="+", type=Path)
    parser.add_argument("--require", action="append", default=[], choices=["surface", "live", "reconstructed"])
    parser.add_argument("--western", type=Path, help="Use the trusted checkout's frame scoring function")
    args = parser.parse_args()
    scoring = None
    if args.western:
        scoring = runpy.run_path(str(args.western / "experiments/gunfight_lab/gate.py"))["game_ms"]
    for root in args.folders:
        summary(root, args.require, scoring)
