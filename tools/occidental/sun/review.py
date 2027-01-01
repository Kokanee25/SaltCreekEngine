"""Validate matched sunlight runs. All plates and dense samples stay private."""
import base64
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from daylight.review import measure, compare

CASES = {"morning":8., "noon":12., "late":16.75, "board":16.75, "slot":16.75, "breach":16.75}
MODES = ("western","sky","sun","trace","reset")
LUMA = np.array([.2126,.7152,.0722])
OUTER = "valley_saloon/side/siding/c24_0"
INNER = "valley_saloon/side/in_ground/board/012_0"


GATHER_MODES = ("western","sky","sun","gather","trace","reset")


def verify(data):
    quick = data["quick"]
    gather = data["method"]=="sun-v2"
    modes = GATHER_MODES if gather else MODES
    size = [768,432] if quick else [1280,720]
    if (data["size"]!=size or data["method"] not in ("sun-v1","sun-v2") or data["members"]!=7025
            or data["build"]!=9079 or data["software"] or set(data["scenes"])!=set(CASES)):
        raise ValueError("Wrong build or scenario")
    if len(data["exposure"])!=2 or not all(np.isfinite(x) and x>0 for x in data["exposure"]):
        raise ValueError("Expected fixed positive exposure")
    rows = {(r["case"],r["mode"]):r for r in data["shots"]}
    if len(rows)!=len(data["shots"]) or set(rows)!={(k,m) for k in CASES for m in modes}:
        raise ValueError("Missing or duplicated frame")
    for name,hour in CASES.items():
        case = data["scenes"][name]
        if case["paths"]!=(128 if quick else 512) or case["direction"][1]<=0 or min(case["energy"])<=0:
            raise ValueError("Missing sun")
        if name in ("board","slot","breach"):
            for key in ("direction","energy"):
                if not np.allclose(case[key],data["scenes"]["late"][key],atol=1e-5):
                    raise ValueError("Sun changed across releases")
        start = rows[name,"western"]
        for mode,num in zip(modes,(0,1,2,4,3,0) if gather else (0,1,2,3,0)):
            r = rows[name,mode]
            if (r["mode_id"]!=num or r["pools"] or r["hour"]!=hour
                    or not np.allclose(r["exposure"],data["exposure"])
                    or any(r[k]!=start[k] for k in ("view","fov","phase","broken","edits"))):
                raise ValueError(f"{name} {mode} camera, sample, lighting or damage mismatch")
            for key in ("frame_ms","gpu_ms"):
                if len(r[key])!=(2 if quick else 10) or not all(np.isfinite(x) and x>0 for x in r[key]):
                    raise ValueError("Bad timing")
        if hour==16.75 and start["view"]!=rows["late","western"]["view"]:
            raise ValueError("Moved camera after release")
    return rows


def rotation(q):
    x,y,z,w = q
    return np.array([[1-2*y*y-2*z*z,2*(x*y-z*w),2*(x*z+y*w)],
                     [2*(x*y+z*w),1-2*x*x-2*z*z,2*(y*z-x*w)],
                     [2*(x*z-y*w),2*(y*z+x*w),1-2*x*x-2*y*y]])


def aperture(scene):
    # Project a 24 x 100 cm rectangle at the missing siding onto a parallel
    # plane 40 cm inboard. Trace toward the sun through oriented solids.
    d = np.array(scene["direction"])
    if d[0] <= 0:
        raise ValueError("Sun on wrong side of siding")
    z,y = np.meshgrid(6.046+(np.arange(48)+.5)*.005,2.05+(np.arange(100)+.5)*.01)
    origins = np.column_stack((np.full(z.size,12.8125),y.ravel(),z.ravel()))-.4*d/d[0]
    clear = np.ones(len(origins),bool)
    for m in scene["members"]:
        if m["kind"]=="glass" or m["broken"]:
            continue
        p = np.array(m["transform"]["p"])
        rot = rotation(m["transform"]["q"])
        half = .5*np.array(m["size"])
        if p[0]+abs(rot[0])@half<origins[0,0]:
            continue
        delta = (origins-p)@rot
        ray = d@rot
        ray = np.where(abs(ray)<1e-12,1e-12,ray)
        a,b = (-half-delta)/ray,(half-delta)/ray
        enter = np.maximum(np.minimum(a,b).max(axis=1),0)
        clear &= np.maximum(a,b).min(axis=1)<enter
    return float(clear.mean())


def read_samples(folder, size, trial=None):
    shape = (size[1]//8,size[0]//8,16)
    samples, traced = (np.fromfile(folder/file,"<f4").reshape(shape)
                       for file in ("samples.bin","traced.bin"))
    valid = traced[:,:,3]==1
    if (not np.isfinite(traced).all() or not np.array_equal(samples[:,:,:12],traced[:,:,:12])
            or np.any(samples[:,:,12:]) or not valid.any() or np.any(traced[~valid])
            or np.any(traced[:,:,8:]<0)
            or not np.allclose(np.linalg.norm(traced[valid,4:7],axis=1),1,atol=.001)):
        raise ValueError("Invalid or mismatched path samples")
    gpu = traced[:,:,8:11]@LUMA
    if trial is not None:
        data = np.fromfile(folder/(trial+".bin"),"<f4").reshape(shape)
        if (not np.array_equal(data[:,:,:12],samples[:,:,:12]) or not np.isfinite(data).all()
                or np.any(data[~valid]) or np.any(data[:,:,12:15]<0)
                or np.any(data[valid,15]!=128)):
            raise ValueError("Stale gather result or wrong path count")
        gpu = data[:,:,12:15]@LUMA
    cpu = traced[:,:,12:15]@LUMA
    delta = gpu[valid]-cpu[valid]
    stats = dict(count=int(valid.sum()),coverage=float(valid.mean()),
                 gpu=float(gpu[valid].mean()),reference=float(cpu[valid].mean()),
                 mae=float(abs(delta).mean()),bias=float(delta.mean()),
                 split=float(traced[valid,15].mean()),
                 weak_weight=float((traced[valid,7]<.05).mean()))
    # Separate the side wall from the deeper room. A good global average
    # can hide opposite errors in the two regions.
    stats["regions"] = {}
    wall = traced[:,:,0]>=12.3
    for name,select in (("near_wall",wall),("room",~wall)):
        mask = select & valid
        if mask.any():
            stats["regions"][name] = dict(count=int(mask.sum()), gpu=float(gpu[mask].mean()),
                reference=float(cpu[mask].mean()),mae=float(abs(gpu[mask]-cpu[mask]).mean()))
    return stats, (gpu,cpu,valid)


def restore(late, scene):
    intact = {m["id"]:m for m in late["members"]}
    current = {m["id"] for m in scene["members"]} | set(scene["missing"])
    if current - intact.keys():
        raise ValueError("Extra members in afternoon snapshot")
    extra = [m for key,m in intact.items() if key not in current]
    for m in extra:
        # Only allow whole boxes beyond the street side of the voxel volume.
        t = m["transform"]
        if t["p"][2]+abs(rotation(t["q"])[2])@np.array(m["size"])*.5>=0:
            raise ValueError("Unexplained change inside the building")
    return dict(scene,members=scene["members"]+extra),len(extra)


def check_restored(folder, restored):
    # Exterior drift never passes on ID location alone. Require a separate
    # replay on identical receivers with all omitted members reinstated.
    control = folder/"restored"
    if not (control/"scene.json").exists():
        raise ValueError("Missing exterior control. Run restore.py before review.")
    if json.loads((control/"scene.json").read_text()) != restored:
        raise ValueError("Wrong restored scene")
    for key in ("samples","traced","voxel","gather"):
        a,b = [np.fromfile(path/(key+".bin"),"<f4").reshape(-1,16)
               for path in (folder,control)]
        if (not a.size or a.shape!=b.shape or not np.array_equal(a[:,:12],b[:,:12])
                or not np.allclose(a,b,rtol=0,atol=1e-7)):
            raise ValueError("Restored members changed "+key)


def damage(name, scene, intact):
    ids = {m["id"] for m in scene["members"]}
    missing = set(scene["missing"])
    if len(ids)!=len(scene["members"]) or ids & missing or len(missing)!=len(scene["missing"]):
        raise ValueError("Member IDs")
    if name in ("morning","noon","late"):
        if missing:
            raise ValueError("Unexpected damage")
        return
    if ids|missing!=intact:
        raise ValueError("Wall trial changed unrelated members")
    if name=="breach":
        if not ({OUTER,INNER}<missing):
            raise ValueError("No breach")
    elif missing!=({OUTER} if name=="board" else {OUTER,INNER}):
        raise ValueError("Wrong wall layer")


def map_uri(values,valid):
    # Display linear incident energy at a common scale, never auto-range each plate.
    import io
    scale = np.sqrt((values/.06).clip(0,1))
    colors = np.array([[12,17,24],[100,53,28],[219,124,50],[255,229,154],[255,255,244]])
    rgb = np.stack([np.interp(scale*4,range(5),c) for c in colors.T],axis=-1)
    rgb[~valid] = [54,65,76]
    stream = io.BytesIO()
    Image.fromarray(rgb.astype(np.uint8)).save(stream,format="PNG")
    return "data:image/png;base64,"+base64.b64encode(stream.getvalue()).decode()


def generate(root):
    report = json.loads((root/"metrics.json").read_text())
    rows = verify(report)
    size = report["size"]
    gather = report["method"]=="sun-v2"
    modes = GATHER_MODES if gather else MODES
    results, photos = {}, {}
    late = json.loads((root/"late"/"scene.json").read_text())
    intact = {m["id"] for m in late["members"]}
    for name in CASES:
        folder = root/name
        scene = json.loads((folder/"scene.json").read_text())
        info = report["scenes"][name]
        if ([scene["width"],scene["height"]]!=size
                or scene["spp"]!=(64 if report["quick"] else 512)
                or not np.allclose(scene["radiance"],info["energy"])
                or not np.allclose(scene["direction"],info["direction"])
                or len(scene["members"])!=info["remaining"] or len(scene["missing"])!=info["broken"]
                or info["grid"]["probes"]!=22880 or info["offline_ms"]<=0):
            raise ValueError("Unmatched path scene")
        control,count = (restore(late,scene) if gather and name in ("board","slot","breach")
                         else (scene,0))
        damage(name,control,intact)
        if count:
            check_restored(folder,control)
        stats, (gpu,cpu,valid) = read_samples(folder,size)
        photos[name+"-gpu"] = map_uri(gpu,valid)
        photos[name+"-cpu"] = map_uri(cpu,valid)
        trials = {}
        if gather:
            for trial in ("voxel","gather"):
                stats07, (values,_,_) = read_samples(folder,size,trial)
                trials[trial] = stats07
                photos[name+"-"+trial+"Map"] = map_uri(values,valid)
        tiles, times = {}, {}
        for mode in modes:
            base = name+"-"+mode
            tiles[mode] = measure(root/(base+".png"),size)[0]
            times[mode] = float(np.median(rows[name,mode]["gpu_ms"]))
            photos[base] = "data:image/jpeg;base64,"+base64.b64encode((root/(base+".jpg")).read_bytes()).decode()
        display = {m:compare(tiles["trace"],tiles[m]) for m in ("western","sky","sun")}
        if gather:
            display["gather"] = compare(tiles["trace"],tiles["gather"])
        display["drift"] = compare(tiles["western"],tiles["reset"])
        display["effect"] = compare(tiles["sky"],tiles["sun"])
        if display["drift"]["mae"]>.015:
            raise ValueError("Unstable control")
        opening = aperture(scene) if CASES[name]==16.75 else None
        results[name] = dict(solar=stats,display=display,median_gpu_ms=times,open=opening,
                             removed=info["broken"],remaining=info["remaining"])
        if gather:
            results[name].update(trials,restored_exterior=count)
        print(name,stats["count"],"sites, display MAE (stops)",
              {k:round(display[k]["mae"],5) for k in ("sky","sun","gather") if k in display},
              "aperture",opening)
    if (results["late"]["open"] or results["board"]["open"] or not results["slot"]["open"]
            or results["breach"]["open"]<=results["slot"]["open"]
            or min(results["breach"]["solar"][x] for x in ("gpu","reference"))<=0):
        raise ValueError("Wall controls failed")
    if gather and min(results["breach"][t]["gpu"] for t in ("voxel","gather"))<=0:
        raise ValueError("Gather did not respond to wall opening")
    data = {k:report[k] for k in ("build","device","quick","size","engine","window","exposure","method")}
    data["cases"] = results
    payload = json.dumps(data,indent=2,allow_nan=False)
    (root/"comparison.json").write_text(payload,encoding="utf8")
    page = (HERE/"viewer.html").read_text(encoding="utf8")
    page = page.replace("__DATA__",payload.replace("<",r"\u003c")).replace("__PHOTOS__",json.dumps(photos))
    (root/"Occidental.html").write_text(page,encoding="utf8")


if __name__=="__main__":
    generate(Path(sys.argv[1]))
