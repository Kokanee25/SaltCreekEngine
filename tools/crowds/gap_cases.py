"""Choose nearby recorded player positions for a controlled, post-fight probe."""
import argparse
import json
from pathlib import Path
from fight_report import read_run


def positions(fights):
    fight, = (f for f in fights if f["style"] == "cover" and f["seed"] == 1)
    times = sorted(w["t"] for w in fight["perf"]["worst"] if w["top"].get("player", 0) > 30)
    if not times:
        raise ValueError("No player spikes above 30 ms")
    return [min(fight["track"], key=lambda sample: abs(sample["t"] - t))["you"][:2] for t in times]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("scratch", type=Path)
    args = parser.parse_args()
    points = positions(read_run(args.archive)[1])
    with (args.scratch / "lab_cases.json").open("x") as file:
        json.dump(points, file)
    print(len(points), "positions")
