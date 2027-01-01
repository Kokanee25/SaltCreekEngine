"""Verify counter controls and write a private offline comparison."""
import base64
import json
from pathlib import Path
import sys
from statistics import median
import math

from PIL import Image
import numpy as np

MODES={
    "before":[True,False,False,False,False],
    "after":[False,True,True,True,True],
    "dry":[False,True,False,True,True],
    "room":[False,True,True,True,False],
    "matte":[False,True,True,False,False],
    "reset":[True,False,False,False,False],
}
VIEWS=("window","pair","serve","rail","detail","counter")


def check(data,method="counter-v1",modes=MODES):
    sizes=([768,432],[384,216]) if data["quick"] else ([1280,720],[640,360])
    deck=data["deck"]
    if (data["method"]!=method or data["size"]!=sizes[0] or data["software"]
            or data["members"]!=7025 or data["build"]!=9079 or data["attachments"]!=3
            or deck["mirror_size"]!=sizes[1] or deck["reflected_parts"]!=6 or deck["triangles"]!=3468
            or deck["map_bytes"]<33554432 or deck["width"]!=.84 or deck["length"]!=3.14):
        raise ValueError("Unexpected room, geometry or texture data")
    rows={(r["case"],r["mode"]):r for r in data["shots"]}
    expected={(v,m) for v in VIEWS for m in (modes if v in ("window","pair") else ("before","after"))}
    if set(rows)!=expected or len(rows)!=len(data["shots"]):
        raise ValueError("Incomplete comparison")
    for v,m in expected:
        row=rows[v,m]
        ref=rows[v,"before"]
        if (row["flags"]!=modes[m] or row["exposure"]!=data["exposure"] or row["pools"]!=0
                or row["hour"]!=12 or row["broken"] or any(row[k]!=ref[k] for k in ("view","focus","fov","edits"))):
            raise ValueError("Treatment, camera or world changed")
        if bool(row["mirror_draws"])!=modes[m][-1]:
            raise ValueError("Unexpected mirror visibility")
        for key in ("frame_ms","gpu_ms"):
            if len(row[key])!=(2 if data["quick"] else 10) or not all(math.isfinite(x) and x>0 for x in row[key]):
                raise ValueError("Invalid timings")


def check_arc(data,keep_counter=False):
    frames=data["motion"]
    if len(frames)!=66 or len({f["view"] for f in frames[:33]})!=33:
        raise ValueError("Incomplete moving camera")
    for j,r in enumerate(frames):
        on=keep_counter or j>=33
        if (r["mode"]!=("after" if j>=33 else "before") or r["i"]!=j%33 or r["view"]!=frames[j%33]["view"]
                or r["paused"] or r["exposure"]!=data["exposure"] or r["pools"] or r["fov"]!=24
                or abs(r["focus"]-.46)>1e-5 or r["mirror"]!=on or r["slab"]!=on or r["original"]==on
                or r["mirror_error"]>1e-5 or r["gpu_ms"]<=0 or not math.isfinite(r["gpu_ms"])
                or (j and r["frame"]<=frames[j-1]["frame"])):
            raise ValueError("Camera or mirror changed")


def comparison(folder,data,reference):
    images,summary={},{}
    def record(key):
        jpg=folder/(key+".jpg")
        with Image.open(jpg) as im:
            if list(im.size)!=data["size"]:
                raise ValueError("Wrong review size")
            im.verify()
        images[key]="data:image/jpeg;base64,"+base64.b64encode(jpg.read_bytes()).decode()
    def read(name):
        with Image.open(folder/(name+".png")) as im:
            if list(im.size)!=data["size"]:
                raise ValueError("Wrong capture size")
            return np.array(im.convert("RGB"),np.int16)
    for row in data["shots"]:
        v,m=row["case"],row["mode"]
        name=v+"-"+m
        record(name)
        pic=read(name)
        ref=reference(m)
        other=read(v+"-"+ref)
        d=np.max(np.abs(pic-other),axis=2)
        summary[name]=dict(reference=ref,pixels=int(np.sum(d>8)),mae=float(d.mean()),
            median_gpu_ms=median(row["gpu_ms"]),visible=row["viewport_draws"],
            mirror_draws=row["mirror_draws"],mirror_gpu_ms=row["mirror_gpu_ms"])
    for i in range(0,33,4):
        for mode in ("before","after"):
            record(f"move{i}-{mode}")
    return images,summary,read


def report(folder,data):
    check_arc(data)
    def reference(m):
        return "before" if m in ("before","after","reset") else ("room" if m=="matte" else "after")
    images,summary,read=comparison(folder,data,reference)
    for v in ("window","pair"):
        reset=summary[v+"-reset"]["pixels"]
        if reset>1280*720*.025 or summary[v+"-after"]["pixels"]<max(20000,3*reset):
            raise ValueError("Unstable reset or missing replacement")
    # The reflection should move the pixels immediately under the glass.
    # Test finish wear on the adjacent wood, independently of the bottle.
    area=read("window-after")
    reset=np.abs(read("window-reset")-read("window-before")).max(axis=2)
    for m,rect in [("room",np.s_[560:715,480:790]),("dry",np.s_[350:690,830:1240])]:
        delta=np.abs(area-read("window-"+m)).max(axis=2)
        changed=int(np.sum(delta[rect]>reset[rect]+8))
        summary["window-"+m]["local_pixels"]=changed
        if changed<200:
            raise ValueError("Missing local response for "+m)
    save(folder,data,images,summary,Path(__file__).parent)


def save(folder,data,images,summary,here):
    style=(here.parent/"glass"/"optics.html").read_text(encoding="utf8").split("<style>")[1].split("</style>")[0]
    page=(here/"viewer.html").read_text(encoding="utf8").replace("__STYLE__",style)
    (folder/"Occidental.html").write_text(page.replace("__IMAGES__",json.dumps(images)),encoding="utf8")
    (folder/"comparison.json").write_text(json.dumps(summary,indent=2),encoding="utf8")
    print("Validated",len(data["shots"]),"conditions and",len(data["motion"]),"moving frames")


def review(folder):
    data=json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    check(data)
    if data["quick"]:
        print("Validated diagnostic captures")
        return
    report(folder,data)


if __name__=="__main__":
    review(Path(sys.argv[1]))
