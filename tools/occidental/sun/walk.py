"""Matched motion study. Offline paths start only after the game exits."""
import base64
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from PIL import Image

from review import LUMA, OUTER, INNER, map_uri, aperture

COUNTS = {"noon":8,"walk":64,"board":8,"slot":8,"breach":8}
CHECKS = {0,7,15,23,35,36,37,38,39,55,63}
SHAPE = (90,160,16)


def history_check(frame, state, old, pose):
    if (not np.isfinite(frame).all() or not np.isfinite(state).all()
            or not np.array_equal(frame[...,:7],state[...,:7])
            or not np.array_equal(frame[...,8:12],state[...,8:12])):
        raise ValueError("Mismatched history input")
    valid = frame[...,3]==1
    link = frame[...,11].astype(np.int32)
    if (not valid.any() or np.any(frame[~valid]) or np.any(state[~valid])
            or np.any(frame[valid,15]!=16) or np.any(link!=frame[...,11])
            or np.any(link<0) or np.any(link>valid.size)
            or np.any(frame[...,8:]<0) or np.any(state[...,12:]<0)
            or not np.array_equal(frame[...,7],state[...,15])):
        raise ValueError("Invalid receiver or ray count")
    used = link>0
    fresh = valid & ~used
    if np.any(state[fresh,15]!=1) or not np.array_equal(state[fresh,12:15],frame[fresh,8:11]):
        raise ValueError("Fresh point has stale lighting")
    if old is None:
        if used.any():
            raise ValueError("History survived a cut")
    elif used.any():
        ids = link[used]-1
        prior = old.reshape(-1,16)[ids]
        now = frame[used]
        delta = now[:,:3]-prior[:,:3]
        n = now[:,4:7]
        pn = prior[:,4:7]
        age = np.minimum(prior[:,15]+1,8)
        # Reconstruct the previous projection independently on CPU.
        transform = np.array(pose[:16]).reshape(4,4).T
        eye = (now[:,:3]-transform[:3,3])@transform[:3,:3]
        depth = -eye[:,2]
        uv = .5+.5*eye[:,:2]*[1,-1]/(depth[:,None]*pose[16:18])
        grid = uv*[160,90]-.5625
        chosen = np.column_stack((ids%160,ids//160))
        radius = np.clip(depth*2*pose[17]/90*1.4,.035,.18)
        if (np.any(prior[:,3]!=1) or np.any(depth<pose[18]) or np.any(depth>pose[19])
                or np.any(uv<-.00001) or np.any(uv>1.00001)
                or np.max(abs(grid-chosen))>1.501
                or np.any((n*pn).sum(1)<.93999)
                or np.any(np.linalg.norm(delta,axis=1)>radius+.00001)
                or any(np.max(abs((delta*v).sum(1)))>.01401 for v in (pn,n))
                or not np.array_equal(state[used,15],age)
                or not np.allclose(state[used,12:15],prior[:,12:15]+
                      (now[:,8:11]-prior[:,12:15])/age[:,None],atol=1e-6,rtol=0)):
            raise ValueError("Reprojection or accumulation failed")
    return valid,used,link


def reference(folder, i, engine, frame):
    control = np.fromfile(folder/f"{i:02}.control","<f4").reshape(SHAPE)
    valid = frame[...,3]==1
    if (not np.array_equal(control[...,:12],frame[...,:12]) or np.any(control[~valid])
            or not np.isfinite(control).all() or np.any(control[valid,15]!=128)):
        raise ValueError("Mismatched Lighting 07 control")
    job = folder/f"reference-{i:02}"
    scene = (folder/"scene.json").read_bytes()
    seed = frame.copy()
    seed[...,12:] = 0
    if not job.exists():
        job.mkdir()
        (job/"scene.json").write_bytes(scene)
        seed.tofile(job/"samples.bin")
    if (job/"scene.json").read_bytes()!=scene or (job/"samples.bin").read_bytes()!=seed.tobytes():
        raise ValueError("Stale reference")
    if not (job/"traced.bin").exists():
        subprocess.run([engine,"sun-reference",job],check=True)
    trace = np.fromfile(job/"traced.bin","<f4").reshape(SHAPE)
    if (not np.array_equal(trace[...,:12],seed[...,:12]) or np.any(trace[~valid])
            or not np.isfinite(trace).all() or np.any(trace[...,12:]<0)):
        raise ValueError("Invalid CPU match")
    return control[...,12:15]@LUMA,trace[...,12:15]@LUMA


def run(root, engine):
    data = json.loads((root/"metrics.json").read_text())
    pairs = [(k,i) for k,n in COUNTS.items() for i in range(n)]
    if (data["method"]!="temporal-v1" or data["members"]!=7025 or data["build"]!=9079
            or data["size"]!=[1280,720] or data["quick"] or data["software"]
            or [(row["case"],row["i"]) for row in data["path"]]!=pairs):
        raise ValueError("Incorrect walkthrough")
    photos,results,openings = {},[],{}
    reference_sun = json.loads((root/"walk"/"scene.json").read_text())
    for key in COUNTS:
        scene = json.loads((root/key/"scene.json").read_text())
        missing = set(scene["missing"])
        if (scene["spp"]!=512 or scene["width"]!=1280 or scene["height"]!=720
                or data["scenes"][key]["hour"]!=(12 if key=="noon" else 16.75)
                or len(missing)!=data["scenes"][key]["broken"]
                or len(scene["members"])!=data["scenes"][key]["remaining"]
                or (key=="breach" and not {OUTER,INNER}<missing)
                or (key!="breach" and missing!={"board":{OUTER},"slot":{OUTER,INNER}}.get(key,set()))):
            raise ValueError("Wrong geometry or damage")
        if key!="noon":
            if not all(np.allclose(scene[k],reference_sun[k]) for k in ("direction","radiance")):
                raise ValueError("Sun changed")
            openings[key] = aperture(scene)
    if not (openings["walk"]==openings["board"]==0<openings["slot"]<openings["breach"]):
        raise ValueError("Wrong aperture")
    for row in data["path"]:
        key,i = row["case"],row["i"]
        name = f"{key}-{i:02}"
        if (row["control"]!=(i in CHECKS) or row["frames"]!=i+1 or row["metres"]>.001
                or row["axis"]>.001 or not np.allclose(row["exposure"],data["exposure"])):
            raise ValueError("Frame drift at "+name)
        if i==0:
            old = pose = residual = None
        folder = root/key
        frame,state = [np.fromfile(folder/f"{i:02}.{ext}","<f4").reshape(SHAPE) for ext in ("bin","history")]
        valid,used,link = history_check(frame,state,old,pose)
        old,pose = state,row["pose"]
        jpg = folder/f"{i:02}.jpg"
        with Image.open(jpg) as im:
            if im.size!=(1280,720):
                raise ValueError("Bad picture")
            im.verify()
        photos[name] = "data:image/jpeg;base64,"+base64.b64encode(jpg.read_bytes()).decode()
        result = dict(key=key,i=i,name=name,points=int(valid.sum()),used=int(used.sum()),
                      age=float(state[valid,15].mean()))
        if row["control"]:
            baseline,cpu = reference(folder,i,engine,frame)
            values = dict(raw=frame[...,8:11]@LUMA,history=state[...,12:15]@LUMA,
                          filtered=frame[...,12:15]@LUMA,baseline=baseline)
            diff = {k:x-cpu for k,x in values.items()}
            result["mean"] = {k:float(x[valid].mean()) for k,x in dict(**values,cpu=cpu).items()}
            result["mae"] = {k:float(abs(x[valid]).mean()) for k,x in diff.items()}
            # An overall score can conceal the cost of disocclusion.
            for group,mask in (("fresh",valid & ~used),("reused",used)):
                if mask.any():
                    result[group] = {k:float(abs(x[mask]).mean()) for k,x in diff.items()}
            if residual is not None and used.any():
                ids = link[used]-1
                result["variation"] = {k:float(abs(x[used]-residual[k].ravel()[ids]).mean())
                                       for k,x in diff.items()}
            residual = diff
            for k,x in dict(**values,cpu=cpu).items():
                photos[name+"-"+k] = map_uri(x,valid)
            print(name,result["mae"],flush=True)
        else:
            residual = None
        results.append(result)
    poses = np.array([r["pose"] for r in data["path"] if r["case"]=="walk"])
    if (np.linalg.norm(poses[7,12:15]-poses[55,12:15])<5 or
            np.any(np.linalg.norm(np.diff(poses[7:56,12:15],axis=0),axis=1)<.01)):
        raise ValueError("Incomplete camera motion")
    summary = dict(frames=results,openings=openings,device=data["device"])
    payload = json.dumps(summary,allow_nan=False,indent=2)
    (root/"comparison.json").write_text(payload,encoding="utf8")
    page = Path(__file__).with_suffix(".html").read_text(encoding="utf8")
    page = page.replace("__DATA__",payload.replace("<",r"\u003c")).replace("__PHOTOS__",json.dumps(photos))
    (root/"Occidental.html").write_text(page,encoding="utf8")


if __name__=="__main__":
    run(*(Path(s).resolve(strict=True) for s in sys.argv[1:]))
