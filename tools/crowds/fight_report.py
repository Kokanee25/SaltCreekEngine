"""Score intact nightly artifacts with Western's gate and rank the failed frames."""
import argparse
from collections import Counter
import json
from pathlib import Path
import runpy
from zipfile import ZipFile


def read_run(archive):
    with ZipFile(archive) as data:
        manifest = json.loads(data.read("manifest.json"))
        command = manifest["command"].split()
        if manifest["jobs"] != 1 or manifest["max_s"] != 180 or not {
                "--wallclock", "--yardstick", "--fixes=all"}.issubset(command):
            raise ValueError(f"{archive}: unexpected runner options")
        paths = sorted(p for p in data.namelist() if p.startswith("fights/") and p.endswith(".json"))
        fights, yards = [], []
        for path in paths:
            fight = json.loads(data.read(path))
            if any(fight[k] != v for k, v in dict(scenario="saloon_b", hour="night",
                    weapon="revolver", variant="D", bodies="studio", fixes="all").items()):
                raise ValueError(f"{path}: wrong setup")
            yard = json.loads(data.read(path.replace("fights/", "yardstick/")))["ms"]
            if not 0 < yard < float("inf") or len(fight["perf"]["worst"]) != 8:
                raise ValueError(f"{path}: incomplete reading")
            fights.append(fight)
            yards.append(yard)
    expected = {(s, i) for s in ("hold", "cover", "push") for i in range(1, 5)}
    if len(fights) != 12 or {(f["style"], f["seed"]) for f in fights} != expected:
        raise ValueError(f"{archive}: incomplete or duplicate matrix")
    return manifest["source"], fights, yards


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("western", type=Path, help="Trusted local checkout providing gate.py")
    p.add_argument("archives", type=Path, nargs="+")
    args = p.parse_args()
    lab = args.western / "experiments/gunfight_lab"
    gate = runpy.run_path(str(lab / "gate.py"))
    config = json.loads((lab / "gate.json").read_text())
    leaders, styles, totals, failures = Counter(), Counter(), Counter(), Counter()
    hidden = 0
    recorded = Counter()
    peaks = Counter()
    for archive in args.archives:
        rev, fights, yards = read_run(archive)
        rows, result = gate["judge"](fights, config, yards=yards)
        limit = result["gate"]
        print(f"{rev} {result['passed']}/12 gate {limit:.3f} ms")
        for row in rows:
            if row["hidden"] and not row["over"]:
                print("  hidden", row["fight"])
                hidden += 1
        for fight in fights:
            name = f"{fight['style']} s{fight['seed']}"
            seen = set()
            for w in fight["perf"]["worst"]:
                cost = gate["game_ms"](w)
                if cost <= limit:
                    continue
                top = max(w["top"], key=w["top"].get)
                for timer in ("people_body", "player", "senses", "people_skeleton", "faces",
                              "ballistics", "voxels", "step"):
                    source = w.get("parts", {}) if timer == "step" else w["top"]
                    if timer in source:
                        recorded[timer] += 1
                        peaks[timer] = max(peaks[timer], source[timer])
                seen.add(top)
                leaders[top] += 1
                styles[name, top] += 1
                totals[top] += (cost - limit) / result["scale"]
                print(f"  {name} {w['t']:.2f}s game {cost:.2f} ms top {top} {w['top'][top]:.2f} ms")
            failures.update(seen)
    print("Hidden only", hidden)
    print("Leader, frames, fights, normalized excess ms (association only)")
    for key, count in leaders.most_common():
        print(key, count, failures[key], round(totals[key], 2))
    print("By fight", styles.most_common())
    for timer in recorded:
        print(timer, "recorded", recorded[timer], "peak ms", peaks[timer])


if __name__ == "__main__":
    main()
