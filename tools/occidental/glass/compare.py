"""Check matched barware captures and write a private offline viewer."""
import base64
import json
import math
from pathlib import Path
from statistics import median
import sys

import numpy as np
from PIL import Image

ORDER = [("pair", k) for k in ("original","hero","medium","far","reset")]
ORDER += [("detail", k) for k in ("original","hero")]


def check(data):
    if data["method"] != "barware-v1" or data["build"] != 9079 or data["members"] != 7025:
        raise ValueError("Unexpected room or method")
    if data["size"] != ([768,432] if data["quick"] else [1280,720]):
        raise ValueError("Unexpected viewport")
    if data["attachments"]!=3:
        raise ValueError("Original bottle parts were not isolated")
    rows = data["shots"]
    if [(r["case"],r["mode"]) for r in rows] != ORDER:
        raise ValueError("Incomplete comparison")
    if len(data["exposure"]) != 2 or not all(math.isfinite(x) and x>0 for x in data["exposure"]):
        raise ValueError("Missing exposure")
    frames = [r["render_frame"] for r in rows]
    if min(frames)<=0 or frames!=sorted(set(frames)):
        raise ValueError("No fresh compositor frame")
    for row in rows:
        base = rows[0] if row["case"]=="pair" else rows[5]
        if (any(row[k]!=base[k] for k in ("view","fov","focus","edits")) or row["pools"]!=2
                or row["generation"]!=1 or row["broken"] or row["hour"]!=12
                or row["exposure"]!=data["exposure"]):
            raise ValueError("Camera, focus, exposure or world changed")
        for key in ("gpu_ms","frame_ms"):
            if len(row[key])!=(2 if data["quick"] else 10) or not all(
                    math.isfinite(s) and s>0 for s in row[key]):
                raise ValueError("Missing timing samples")
    tris = [r["triangles"] for r in rows]
    if not (tris[1]>tris[2]>tris[3]>0 and tris[6]==tris[1] and tris[0]==tris[4]==tris[5]==0):
        raise ValueError("Invalid detail levels")


def read(path, size):
    with Image.open(path) as im:
        if list(im.size)!=size or im.mode not in ("RGB","RGBA"):
            raise ValueError("Bad capture")
        return np.asarray(im, dtype=np.float32)[:,:,:3] / 255


def review(folder):
    log = (folder/"run.log").read_text(encoding="utf8")
    before, done, _ = log.partition("OCC COMPLETE")
    if not done or "SCRIPT ERROR:" in log or "ERROR:" in before:
        raise ValueError("Check capture errors before reviewing")
    data = json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    check(data)
    images, results, controls = {}, {}, {}
    for row in data["shots"]:
        view, mode = row["case"], row["mode"]
        name = f"{view}-{mode}"
        rgb = read(folder/(name+".png"),data["size"])
        if mode=="original":
            controls[view] = rgb
        change = np.max(abs(rgb - controls[view]), axis=2)
        results[name] = dict(changed_pct=float(100*np.mean(change>16/255)),
                             draws=row["draws"], triangles=row["triangles"],
                             viewport_gpu_ms=median(row["gpu_ms"]), video_bytes=row["video_bytes"])
        images[name] = "data:image/jpeg;base64," + base64.b64encode((folder/(name+".jpg")).read_bytes()).decode()
    if (results["pair-reset"]["changed_pct"]>2.0 or
            any(results[key]["changed_pct"]<1 for key in ("pair-hero","detail-hero"))):
        raise ValueError("Missing visible change or unstable reset")
    page = Path(__file__).with_name("viewer.html").read_text(encoding="utf8")
    page = page.replace("__IMAGES__",json.dumps(images)).replace("__SIZE__"," × ".join(map(str,data["size"])))
    (folder/"Occidental.html").write_text(page, encoding="utf8")
    (folder/"comparison.json").write_text(json.dumps(results,indent=2),encoding="utf8")
    print("Validated", len(results), "captures")


if __name__=="__main__":
    review(Path(sys.argv[1]))
