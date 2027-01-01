"""Validate matched room optics, record effect sizes, build a local review."""
import base64
import json
import math
from pathlib import Path
from statistics import median
import sys

import numpy as np
from PIL import Image

from compare import read

FLAGS = {
    "before": (False,False,False,False),
    "after": (True,True,True,True),
    "matte": (True,False,True,True),
    "clear": (True,True,False,True),
    "bare": (True,True,True,False),
    "shadow": (True,True,True,True),
    "reset": (False,False,False,False),
}
VIEWS = ("pair","detail","window","counter")
EXTRAS = {"detail":("matte","clear","reset"),"counter":("bare","shadow","reset"),
          "window":("bare","shadow","reset")}
NAMES = ("enabled","reflection","absorption","contacts")


def flags(mode):
    return dict(zip(NAMES,FLAGS[mode]),projected=FLAGS[mode][3] and mode!="shadow")


def check(data):
    if (data["method"]!="barware-v2" or data["members"]!=7025 or data["build"]!=9079
            or data["attachments"]!=3 or data["software"] or data["window"]!=[640,360]):
        raise ValueError("Unexpected build, renderer or room")
    quick = data["quick"]
    count = 2 if quick else 10
    if data["size"]!=([768,432] if quick else [1280,720]):
        raise ValueError("Viewport changed")
    p = data["probe"]
    if (len(p["peaks"])!=6 or p["size"]!=256 or p["bytes"]<=0 or p["elapsed_ms"]<=0
            or max(p["peaks"])<=0 or not all(math.isfinite(v) and v>0 for v in p["energy"])):
        raise ValueError("Missing room")
    if not all(math.isfinite(x) and x>0 for x in data["exposure"]):
        raise ValueError("Invalid exposure")
    by_id = {(r["case"],r["mode"]):r for r in data["shots"]}
    expected = {(v,m) for v in VIEWS for m in ("before","after")}
    expected.update((view,m) for view,items in EXTRAS.items() for m in items)
    if len(by_id)!=len(data["shots"]) or expected!=set(by_id):
        raise ValueError("Incomplete comparison")
    for v,m in expected:
        row = by_id[v,m]
        ref = by_id[v,"before"]
        if (row["flags"]!=flags(m) or row["pools"]!=0 or row["broken"] or row["hour"]!=12
                or row["exposure"]!=data["exposure"] or row["triangles"]!=24816
                or any(row[k]!=ref[k] for k in ("view","focus","fov","edits"))):
            raise ValueError("Different camera, lighting, mesh or treatment")
        for k in ("frame_ms","gpu_ms"):
            if len(row[k])!=count or not all(math.isfinite(x) and x>0 for x in row[k]):
                raise ValueError("Invalid timings")
    if quick:
        return
    check_motion(data["motion"],data["exposure"])


def check_motion(rows,exposure):
    if len(rows)!=66 or len({r["view"] for r in rows[:33]})!=33:
        raise ValueError("Incomplete camera arc")
    for i,r in enumerate(rows):
        mode = "before" if i<33 else "after"
        if (r["mode"]!=mode or r["flags"]!=flags(mode) or r["i"]!=i%33
                or r["view"]!=rows[i%33]["view"] or r["paused"] or r["pools"]!=0
                or r["exposure"]!=exposure or r["fov"]!=24 or abs(r["focus"]-.46)>1e-5
                or not math.isfinite(r["gpu_ms"]) or r["gpu_ms"]<=0
                or (i and r["frame"]<=rows[i-1]["frame"])):
            raise ValueError("Mismatched motion frame")


def wood_blocks(difference,noise,local=False):
    # Ignore the upper third of the view where the windows can flicker.
    # A real shadow must consistently darken an area of wood. Individual
    # noisy highlights passing a per-pixel threshold are insufficient.
    def blocks(values):
        if local:
            # Only wood in both fixed views, excluding bottle and glass.
            return values[440:660,300:500].reshape(11,20,10,20).mean(axis=(1,3))
        return values[240:].reshape(24,20,64,20).mean(axis=(1,3))
    return int(np.sum(blocks(difference)>4+abs(blocks(noise))))


def full_review(folder,data):
    log = (folder/"run.log").read_text(encoding="utf8")
    if "OCC COMPLETE" not in log or "ERROR:" in log.split("OCC COMPLETE")[0]:
        raise ValueError("Unclean capture")
    pictures, summary = {}, {}

    def picture(name):
        path = folder/(name+".jpg")
        with Image.open(path) as im:
            if list(im.size)!=data["size"]:
                raise ValueError("Bad review size")
            im.verify()
        pictures[name] = "data:image/jpeg;base64,"+base64.b64encode(path.read_bytes()).decode()
    for row in data["shots"]:
        view,mode = row["case"],row["mode"]
        name = view+"-"+mode
        picture(name)
        current = read(folder/(name+".png"),data["size"])
        other = "before" if mode in ("before","after","reset") else ("shadow" if mode=="bare" else "after")
        base = read(folder/(view+"-"+other+".png"),data["size"])
        delta = np.max(abs(current-base),axis=2)
        count = int(np.sum(delta>8/255))
        if mode=="reset" and count>delta.size*.025:
            raise ValueError("Failed to restore original shader")
        summary[name] = dict(reference=other,changed_pixels=count,changed_pct=100*count/delta.size,
            median_gpu_ms=median(row["gpu_ms"]),draws=row["draws"],visible=row["viewport_draws"],
            video_bytes=row["video_bytes"])
    floor = summary["detail-reset"]["changed_pixels"]
    for mode in ("after","matte","clear"):
        if summary["detail-"+mode]["changed_pixels"]<max(32,2*floor):
            raise ValueError(f"Insufficient change above reset noise for {mode}")
    for view in ("counter","window"):
        def red(mode):
            return read(folder/(view+"-"+mode+".png"),data["size"])[:,:,0]*255
        noise = red("reset")-red("before")
        shade = red("shadow")
        for mode,diff in [("bare",red("bare")-shade),("shadow",red("after")-shade)]:
            summary[view+"-"+mode]["blocks"] = wood_blocks(diff,noise)
            local = wood_blocks(diff,noise,local=True)
            if local<6:
                raise ValueError(f"Missing tabletop response for {mode} in {view}")
            summary[view+"-"+mode]["local_blocks"] = local
    for i in range(0,33,4):
        for mode in ("before","after"):
            picture(f"move{i}-{mode}")
    if len(set(pictures.values()))<26:
        raise ValueError("Repeated or stale images")
    page = Path(__file__).with_name("optics.html").read_text(encoding="utf8")
    (folder/"Occidental.html").write_text(page.replace("__IMAGES__",json.dumps(pictures)),encoding="utf8")
    (folder/"comparison.json").write_text(json.dumps(summary,indent=2),encoding="utf8")
    print("Validated",len(summary),"conditions and",len(data["motion"]),"moving frames")


def review(folder):
    data = json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    check(data)
    if data["quick"]:
        print("Validated diagnostic controls")
        return
    full_review(folder,data)


if __name__=="__main__":
    review(Path(sys.argv[1]))
