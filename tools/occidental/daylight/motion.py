"""Verify live camera alignment and dirty probe updates, then assemble an offline review."""
import base64
import json
import math
import sys
from pathlib import Path
from statistics import median

from review import measure, compare

SCENES = ("entry", "bar", "wall", "board", "breach")
PROBES = 26 * 20 * 44


def regions(tiles):
    # Stable 16 x 9 tile coordinates. Report display changes in stops,
    # with the same masks for both viewport sizes. These include the
    # surroundings of the named feature, not segmented object measurements.
    areas = {
        "bar": {"gallery": (5, 2, 7, 3), "floor": (5, 8, 8, 9), "stove base": (9, 8, 11, 9)},
        "wall": {"left window": (1, 3, 3, 4), "stair shadow": (10, 7, 12, 8),
                 "doorway floor": (5, 5, 7, 6)},
    }
    result = {}
    for key, masks in areas.items():
        result[key] = {}
        for label, (x0, y0, x1, y1) in masks.items():
            delta = tiles[key+"-B"] - tiles[key+"-A"]
            result[key][label] = round(float(delta[y0:y1, x0:x1].mean()), 3)
    return result


def check_trace(report):
    steps = 6 if report["quick"] else 24
    path = report["path"]
    if [(r["leg"], r["step"]) for r in path] != [
            (leg, i+1) for leg in ("bar", "wall") for i in range(steps)]:
        raise ValueError("Incomplete camera path")
    if any(a["frame"] >= b["frame"] for a, b in zip(path, path[1:])):
        raise ValueError("Repeated frame during movement")
    if any(not 0 <= r[key] <= .001 for r in path for key in ("metres", "axis_error")):
        raise ValueError("Camera missed the requested pose")
    if [r["case"] for r in report["changes"]] != ["board", "breach"]:
        raise ValueError("Expected a single board then an opening")
    for row in report["changes"]:
        if row["delay_frames"] != 1 or not 0 < row["bytes"] < 130*100*220*4:
            raise ValueError("Late or missing grid patch")
        if row["case"] == "board" and row["members"] != 1:
            raise ValueError("Expected one board in the first patch")


def check_fields(rows):
    previous = 0
    solids = rows["bar", "lab1"]["control"]["solid_cells"]
    for key in SCENES:
        row = rows[key, "B"]
        f = row["field"]
        if (not 0 < f["valid"] <= PROBES or f["patch_count"] != 27
                or not 0 <= f["patch_sky"] <= 1 or not f["green_bounce"] > 0):
            raise ValueError("Missing field or wall samples")
        if key in ("entry", "bar", "wall"):
            if f["generation"] != 1 or f["retraced"] != PROBES:
                raise ValueError("Field rebuilt during camera motion")
        elif f["generation"] <= previous or not 0 < f["retraced"] < PROBES:
            raise ValueError("No partial update")
        previous = f["generation"]
        if key in ("board", "breach"):
            if row["control"]["match"] is not True:
                raise ValueError("Incremental field differs from full rebuild")
            if not 0 < row["control"]["solid_cells"] < solids:
                raise ValueError("No newly exposed cells")
            solids = row["control"]["solid_cells"]
    if rows["bar", "lab1"]["control"]["match"] is not True:
        raise ValueError("Probe values drifted during motion")
    if not rows["breach", "B"]["field"]["patch_sky"] > rows["wall", "B"]["field"]["patch_sky"]:
        raise ValueError("No increase in sky visibility after breach")


def review(folder):
    log = (folder/"run.log").read_text(encoding="utf8")
    before, done, _ = log.partition("OCC COMPLETE")
    if not done or "SCRIPT ERROR:" in log or any(line.startswith("ERROR:") for line in before.splitlines()):
        raise ValueError("Missing completion or capture error in run.log")
    report = json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    size = report["size"]
    if (report["method"] != "daylight-v2" or report["build"] != 9079 or report["members"] != 7025
            or size != ([768, 432] if report["quick"] else [1280, 720])
            or len(report["exposure"]) != 2 or not all(math.isfinite(x) and x > 0 for x in report["exposure"])):
        raise ValueError("Unexpected fixture, exposure or size")
    check_trace(report)
    rows = {(r["case"], r["mode"]): r for r in report["shots"]}
    expected = [(k, m) for k in SCENES for m in (("A", "B", "plain", "lab1") if k == "bar" else ("A", "B"))]
    if list(rows) != expected or len(report["shots"]) != len(expected):
        raise ValueError("Incomplete run")
    check_fields(rows)
    if rows["bar", "lab1"]["control"]["solid_cells"] != report["initial"]["solid_cells"]:
        raise ValueError("Initial occupancy differs from control")
    tiles, images, results = {}, {}, {}
    for (key, mode), row in rows.items():
        if any(row[k] != rows[key, "A"][k] for k in ("hour", "view", "fov", "broken", "edits")):
            raise ValueError("Mismatched camera or world")
        if key in ("board", "breach") and any(
                row[k] != rows["wall", "A"][k] for k in ("view", "fov")):
            raise ValueError("Wall camera moved")
        if row["broken"] != {"board": 1, "breach": 41}.get(key, 0):
            raise ValueError("Unexpected damage")
        if row["hour"] != 12 or row["pools"]:
            raise ValueError("Expected noon without extra spotlights")
        for samples in (row["frame_ms"], row["gpu_ms"]):
            if len(samples) != (2 if report["quick"] else 10) or not all(
                    math.isfinite(x) and x > 0 for x in samples):
                raise ValueError("Invalid timing samples")
        name = f"{key}-{mode}"
        tiles[name], stats = measure(folder/(name+".png"), size)
        results[name] = {**stats, "viewport_gpu_ms": median(row["gpu_ms"]), "draws": row["draws"]}
        if mode != "plain":
            images[name] = "data:image/jpeg;base64," + base64.b64encode((folder/(name+".jpg")).read_bytes()).decode()
    for key in SCENES:
        delta = compare(tiles[key+"-A"], tiles[key+"-B"])
        if delta["mae"] < .01:
            raise ValueError(f"Missing lighting contrast at {key}")
        results[key] = delta
    results["lens_control"] = compare(tiles["bar-lab1"], tiles["bar-plain"])
    results["detail"] = compare(tiles["bar-plain"], tiles["bar-B"])
    results["regions"] = regions(tiles)
    if results["lens_control"]["mae"] > .05:
        raise ValueError("Moving resolve missed the fixed-camera baseline")
    sky = [round(100*rows[k, "B"]["field"]["patch_sky"], 2) for k in SCENES[2:]]
    template = Path(__file__).with_name("motion.html").read_text(encoding="utf8")
    page = template.replace("__FRAMES__", json.dumps(images)).replace("__SKY__", json.dumps(sky))
    page = page.replace("__AREAS__", json.dumps(results["regions"]))
    (folder/"Occidental.html").write_text(page.replace("__SIZE__", " × ".join(map(str, size))), encoding="utf8")
    (folder/"comparison.json").write_text(json.dumps(results, indent=2), encoding="utf8")
    print("Verified", len(report["path"]), "camera poses, full field equality and sky fractions (%)", sky)


if __name__ == "__main__":
    review(Path(sys.argv[1]))
