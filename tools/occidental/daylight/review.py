"""Validate the lab triplets and compare 16 x 9 tiles in linear light."""
import base64
import html
import json
import sys
from pathlib import Path
from statistics import median

import numpy as np
from PIL import Image


def measure(path, size):
    with Image.open(path) as im:
        if list(im.size) != size or im.mode not in ("RGB", "RGBA"):
            raise ValueError(f"Unexpected capture {path.name}")
        rgb = np.asarray(im)[:, :, :3].astype(np.float32) / 255
    linear = np.where(rgb <= .04045, rgb / 12.92, ((rgb+.055)/1.055)**2.4)
    y = linear @ np.array([.2126, .7152, .0722], dtype=np.float32)
    tiles = y.reshape(9, size[1]//9, 16, size[0]//16).mean((1, 3))
    return np.log2(tiles.clip(.001)), dict(
        median=float(np.median(y)), black_pct=float(100*(y < .001).mean()),
        clipped_pct=float(100*(rgb.max(axis=2) >= 254/255).mean()))


def compare(a, b):
    delta = b-a
    return dict(mae=float(abs(delta).mean()), bias=float(delta.mean()),
                spatial=float(abs(delta-delta.mean()).mean()))


def validate(folder, report):
    if report["members"] != 7025 or report["method"] != "daylight-v1" or report["build"] != 9079:
        raise ValueError("Wrong geometry or capture method")
    if len(report["exposure"]) != 2 or not all(np.isfinite(v) and v > 0 for v in report["exposure"]):
        raise ValueError("Missing exposure settings")
    quick = report["quick"]
    scenes = ["bar"] if quick else ["bar", "wall", "breach"]
    modes = ["A", "B", "reset"] if quick else ["A", "B", "dense", "reset"]
    rows = report["shots"]
    if [(s["case"], s["mode"]) for s in rows] != [(k, m) for k in scenes for m in modes]:
        raise ValueError("Incomplete capture or wrong order")
    if report["size"] != ([768,432] if quick else [1280,720]):
        raise ValueError("Unexpected view size")
    results = {}
    for scene in scenes:
        group = [s for s in rows if s["case"] == scene]
        group0 = group[0]
        tiles = {}
        result = {}
        for row in group:
            mode = row["mode"]
            if any(row[k] != group0[k] for k in ("view", "fov", "hour", "broken", "edits")):
                raise ValueError("Camera or scene drift")
            if row["pools"] or row["hour"] != 12 or (row["broken"] > 0) != (scene == "breach"):
                raise ValueError("Incorrect scene setup")
            tiles[mode], result[mode] = measure(folder/f"{scene}-{mode}.png", report["size"])
            if len(row["gpu_ms"]) != (2 if quick else 10) or not np.isfinite(row["gpu_ms"]).all():
                raise ValueError("Missing timer readings")
            result[mode]["median_gpu_ms"] = median(row["gpu_ms"])
            if mode in ("B", "dense"):
                field = row["field"]
                if (field["samples"] != (64 if mode == "B" else 512) or field["probes"] != 22880 or
                        field["valid"] < 1000 or field["patch_count"] < 1 or
                        field["green_bounce"] <= 0 or field["applied_frames"] < 1):
                    raise ValueError("No live probe data")
                result[mode]["field"] = field
        result["change"] = compare(tiles["A"],tiles["B"])
        result["drift"] = compare(tiles["A"],tiles["reset"])
        if result["change"]["mae"] < .001:
            raise ValueError("No visible change")
        if "dense" in tiles:
            for metric in ("solid_cells","valid","patch_count"):
                if result["B"]["field"][metric] != result["dense"]["field"][metric]:
                    raise ValueError("Geometry changed between sample counts")
            result["sampling"] = compare(tiles["dense"],tiles["B"])
        results[scene] = result
    if not quick:
        if rows[4]["view"] != rows[8]["view"] or rows[4]["fov"] != rows[8]["fov"]:
            raise ValueError("Mismatched opening cameras")
        for mode in ("B","dense"):
            before, after = (results[k][mode]["field"] for k in ("wall","breach"))
            if before["solid_cells"] <= after["solid_cells"] or before["patch_sky"] >= after["patch_sky"]:
                raise ValueError("Opened wall did not increase sky visibility at the test patch")
    return results


def viewer(folder, report, results):
    frames = {}
    for key, row in results.items():
        frames[key] = item = {k: row[k]["mae"] for k in ("change","drift","sampling") if k in row}
        for mode in ("A","B","dense"):
            if mode not in row:
                continue
            path = folder/f"{key}-{mode}.jpg"
            if not path.exists():
                path = path.with_suffix(".png")
            mime = "jpeg" if path.suffix == ".jpg" else "png"
            item[mode] = f"data:image/{mime};base64," + base64.b64encode(path.read_bytes()).decode("ascii")
        if "dense" in row:
            item["sky"] = 100*row["dense"]["field"]["patch_sky"]
    page = Path(__file__).with_name("review.html").read_text(encoding="utf8")
    page = page.replace("@@DEVICE@@", html.escape(report["device"]))
    page = page.replace("@@SIZE@@", " × ".join(map(str, report["size"])))
    (folder/"Occidental.html").write_text(page.replace("@@DATA@@", json.dumps(frames)), encoding="utf8")


if __name__ == "__main__":
    root = Path(sys.argv[1])
    report = json.loads((root/"metrics.json").read_text(encoding="utf8"))
    results = validate(root, report)
    viewer(root, report, results)
    (root/"scores.json").write_text(json.dumps(results, indent=2), encoding="utf8")
    for key,row in results.items():
        print(key, "change / drift (stops)", round(row["change"]["mae"],4), round(row["drift"]["mae"],4))
