"""Matched bar views, one variable at a time. Never grade the captures."""
import base64
import json
import math
import sys
from pathlib import Path
from statistics import median

import numpy as np
from PIL import Image

from review import measure, compare

MODES = ("lab2", "materials", "both", "lighting", "reset")
# Normalized by the native bar viewport. These are regions, not object masks.
CROPS = {"post": (598, 155, 639, 487), "stove": (755, 574, 883, 635),
         "pipe": (852, 288, 876, 383), "chair": (185, 503, 250, 618),
         "floor": (428, 653, 661, 717), "backbar": (924, 293, 1198, 404)}


def details(path):
    with Image.open(path) as image:
        rgb = np.asarray(image, dtype=np.float32)[:, :, :3] / 255.
    linear = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055)**2.4)
    y = linear @ np.array([.2126, .7152, .0722], dtype=np.float32)
    log_y = np.log2(y.clip(.001))
    stats = {}
    for name, box in CROPS.items():
        x, t, r, b = [round(v * y.shape[1] / 1280) for v in box]
        roi = log_y[t:b, x:r]
        # Local contrast in stops per horizontal pixel. Useful for spotting
        # exaggerated vertical grain on the post. Also includes real edges.
        stats[name] = dict(stops=float(roi.mean()), contrast=float(abs(np.diff(roi, axis=1)).mean()),
                           rgb=rgb[t:b, x:r].mean(axis=(0, 1)).tolist())
    return stats


def check(report):
    if (report["method"] != "surfaces-v1" or report["build"] != 9079 or report["members"] != 7025
            or report["size"] != ([768, 432] if report["quick"] else [1280, 720])):
        raise ValueError("Wrong geometry, version or viewport")
    shots = report["shots"]
    if tuple(row["mode"] for row in shots) != MODES:
        raise ValueError("Missing condition or reset")
    if len(report["exposure"]) != 2 or not all(math.isfinite(n) and n > 0 for n in report["exposure"]):
        raise ValueError("Missing exposure")
    frame = 0
    for row in shots:
        mode = row["mode"]
        if (row["case"] != "bar" or row["view"] != shots[0]["view"] or row["broken"]
                or row["fov"] != 63 or row["hour"] != 12 or row["automatic"]
                or row["exposure"] != report["exposure"]):
            raise ValueError("Camera, world or exposure changed")
        if row["generation"] != 1 or row["frame"] <= frame:
            raise ValueError("Inactive or rebuilt Lab 02 field")
        frame = row["frame"]
        for samples in (row["gpu_ms"], row["frame_ms"]):
            if len(samples) != (2 if report["quick"] else 10) or not all(
                    math.isfinite(n) and n > 0 for n in samples):
                raise ValueError("Invalid frame or GPU samples")
        if mode in ("lab2", "reset") and (row["changes"] or row["edits"] != shots[0]["edits"]):
            raise ValueError("Undo failed")
        if row["pools"]:
            raise ValueError("Expected existing light sources only")
    mats, both, lighting = [shots[i]["changes"] for i in (1, 2, 3)]
    if (set(mats) != {"timber", "furniture", "oak_batches", "iron"} or set(lighting) != {"windows"}
            or {**mats, **lighting} != both or not all(n > 0 for n in both.values())):
        raise ValueError("Treatments were not isolated")


def review(folder):
    log = (folder / "run.log").read_text(encoding="utf8")
    before, done, _ = log.partition("OCC COMPLETE")
    if not done or "SCRIPT ERROR:" in log or any(line.startswith("ERROR:") for line in before.splitlines()):
        raise ValueError("Incomplete or failed capture")
    report = json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    check(report)
    tiles, images, results = {}, {}, {}
    for row in report["shots"]:
        mode = row["mode"]
        path = folder / f"bar-{mode}.png"
        tiles[mode], stats = measure(path, report["size"])
        images[mode] = "data:image/jpeg;base64," + base64.b64encode(path.with_suffix(".jpg").read_bytes()).decode()
        results[mode] = dict(**stats, regions=details(path), viewport_gpu_ms=median(row["gpu_ms"]),
                             draws=row["draws"], **compare(tiles["lab2"], tiles[mode]))
    drift = results["reset"]["mae"]
    if drift > .05 or any(results[m]["mae"] <= max(.01, drift) for m in MODES[1:4]):
        raise ValueError("Reset drift or missing treatment effect")
    page = Path(__file__).with_suffix(".html").read_text(encoding="utf8")
    page = page.replace("__IMAGES__", json.dumps(images)).replace("__SIZE__", " × ".join(map(str, report["size"])))
    (folder/"Occidental.html").write_text(page, encoding="utf8")
    (folder/"comparison.json").write_text(json.dumps(results, indent=2), encoding="utf8")
    print("Verified five matched views. Mean absolute difference from Lab 02 in stops")
    print({m: round(r["mae"], 4) for m, r in results.items()})


if __name__ == "__main__":
    review(Path(sys.argv[1]))
