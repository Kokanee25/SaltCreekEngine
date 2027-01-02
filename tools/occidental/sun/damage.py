"""Score three GPU policies against a verified Lighting 09 capture and its CPU traces."""
from pathlib import Path
import base64
import json
import sys

import numpy as np

from walk import (COUNTS, CHECKS, LUMA, SHAPE, check_paths, check_transfer,
                  history_check, map_uri, path_map, reference, restore_release, tag_for)

MODES = ("hashed", "exact", "cold")
BREAKS = ("board", "slot", "breach")


def read(path):
    return np.fromfile(path,"<f4").reshape(SHAPE)


def slots(scene):
    names = [m["id"] for m in scene["members"] if not m["broken"] and m["kind"]!="glass"]
    if len(set(names))!=len(names) or len(names)>7168:
        raise ValueError("Duplicate member or mask overflow")
    return {name:i for i,name in enumerate(sorted(names))}


def masks(path,mode):
    data = np.fromfile(path,"<u4")
    return data.reshape(224,14400).T if mode=="exact" else data.reshape(14400,32)


def check_input(frame, original, mode):
    if not np.array_equal(frame[...,:7],original[...,:7]):
        raise ValueError("Different receivers")
    if mode=="cold" and np.any(frame[...,11]):
        raise ValueError("Cold control used history")
    if mode=="hashed" and (not np.array_equal(frame[...,11],original[...,11])
            or not np.allclose(frame[...,12:15],original[...,12:15],atol=1e-6,rtol=0)):
        raise ValueError("Replay did not reproduce Lighting 09")


def metrics(values, mask):
    return {mode:float(abs(error[mask]).mean()) for mode,error in values.items()}


def panel(folder, row, frames, cpu, valid, used, rejected):
    key = row["key"]
    labels = {"board":"Outer siding", "slot":"Inner lining", "breach":"Wider collapse"}
    image = base64.b64encode((folder/"00.jpg").read_bytes()).decode()
    html = [f'<section id="{key}"><h2>{labels[key]}</h2>',
            f'<img alt="Lighting 09 camera" src="data:image/jpeg;base64,{image}">',
            '<small>Lighting 09 capture · camera reference</small>',
            '<h3>Where did we keep the previous light?</h3><div>']
    for mode,label in (("hashed","09"),("exact","10")):
        color = path_map(valid,used[mode],rejected[mode])
        html.append(f'<figure><img alt="{label} decisions" src="{color}">'
                    f'<figcaption>{label} · {row[mode]["rejected"]:,} resets</figcaption></figure>')
    html.append('</div><p>Orange = reset after damage. Blue = reused. Cream = no matching surface.</p>'
                '<h3>Bounced sunlight and mean error</h3><div>')
    for mode,label in (("hashed","09"),("exact","10"),("cold","Fresh 64"),("cpu","Reference")):
        value = cpu if mode=="cpu" else frames[mode][...,12:15]@LUMA
        note = "512 paths" if mode=="cpu" else f'{row["mae"][mode]:.6f}'
        html.append(f'<figure><img alt="{label} light" src="{map_uri(value,valid)}">'
                    f'<figcaption>{label} · {note}</figcaption></figure>')
    html.append('</div>')
    if row["changed_count"]>1:
        html.append(f'<p>At the {row["changed_count"]:,} points where restoring the boards changed the reference, '
                    f'error went from {row["changed"]["hashed"]:.6f} to {row["changed"]["exact"]:.6f}. '
                    f'Fresh 64 scored {row["changed"]["cold"]:.6f}.</p>')
    else:
        html.append('<p>The inner lining still blocks the direct light. Too few points changed to score separately.</p>')
    return "".join(html)+"</section>"


def run(src, dst, engine):
    data = json.loads((src/"metrics.json").read_text())
    replay = json.loads((dst/"damage.json").read_text())
    checks = json.loads((src/"comparison.json").read_text())["frames"]
    pairs = [(k,i) for k,n in COUNTS.items() for i in range(n)]
    if (data["method"]!="temporal-v2" or data["build"]!=9079 or data["size"]!=[1280,720]
            or [(r["case"],r["i"]) for r in data["path"]]!=pairs
            or [(r["key"],r["i"]) for r in checks]!=pairs):
        raise ValueError("Wrong capture")
    previous, results, panels = {}, [], []
    pose = None
    for (key,i),row,check in zip(pairs,data["path"],checks):
        stats = replay["scenes"][key]
        if i==0:
            scene = json.loads((src/key/"scene.json").read_text())
            if scene["spp"]!=512:
                raise ValueError("Wrong reference quality")
            transfer = {}
            if key in ("board","slot"):
                for mode in ("hashed","exact"):
                    info = stats[mode]["transfer"]
                    if not info["carry"]:
                        raise ValueError("Missing transfer")
                    tags = check_transfer(before,scene,info,tag_for if mode=="hashed" else ids.__getitem__)
                    transfer[mode] = masks(dst/prev/f"{COUNTS[prev]-1:02}.{mode}.deps",mode),tags
            else:
                if any(stats[m]["transfer"]["carry"] for m in ("hashed","exact")):
                    raise ValueError("Unsafe transfer")
                ids = slots(scene)
                previous.clear()
            before, prev = scene,key
        orig = read(src/key/f"{i:02}.bin")
        summary = dict(key=key,i=i,points=check["points"])
        frames, used, rejected = {}, {}, {}
        for mode in MODES:
            name = dst/key/f"{i:02}.{mode}"
            frame, state = read(name),read(str(name)+".history")
            check_input(frame,orig,mode)
            if mode=="hashed" and i==COUNTS[key]-1:
                if not np.array_equal(masks(str(name)+".deps",mode),
                                      masks(src/key/f"{i:02}.deps",mode)):
                    raise ValueError("Replay changed recorded dependencies")
            valid,reused,link = history_check(frame,state,previous.get(mode),pose,True)
            dropped = check_paths(state,link,*(transfer.get(mode,()) if i==0 else ()))
            if mode!="cold":
                previous[mode] = state
            if int(valid.sum())!=check["points"]:
                raise ValueError("Incorrect sample count")
            ms = stats["gpu_ms"][f"solar-{i}-{mode}"]
            if not np.isfinite(ms) or ms<=0:
                raise ValueError("Missing timing")
            frames[mode],used[mode],rejected[mode] = frame,reused,dropped
            summary[mode] = dict(used=int(reused.sum()),rejected=int(dropped.sum()),
                                 paths=int(frame[...,15].sum()),ms=ms)
        pose = row["pose"]
        if key not in ("board","slot") and not np.array_equal(frames["hashed"],frames["exact"]):
            raise ValueError("Policy changed lighting without a small release")
        if i==0 and key not in ("board","slot") and not np.array_equal(frames["cold"],frames["exact"]):
            raise ValueError("Different cold start")
        if i in CHECKS:
            _,cpu = reference(src/key,i,engine,orig)
            diff = {k:f[...,12:15]@LUMA-cpu for k,f in frames.items()}
            summary["mae"] = metrics(diff,valid)
            if i==0 and key in BREAKS:
                delta = cpu-restore_release(src/key,key,engine,orig)
                changed = (abs(delta)>1e-6)&valid
                if changed.sum()!=check["release"]["changed"]:
                    raise ValueError("Changed reference support")
                summary["changed_count"] = int(changed.sum())
                if changed.any():
                    summary["changed"] = metrics(diff,changed)
                for mode in MODES:
                    summary[mode]["changed_reuse"] = int((changed & used[mode]).sum())
                spared = rejected["hashed"] & used["exact"]
                summary["spared"] = int(spared.sum())
                summary["spared_changed"] = int((spared & changed).sum())
                if (spared & changed).any():
                    summary["spared_mae"] = metrics(diff,spared & changed)
                panels.append(panel(src/key,summary,frames,cpu,valid,used,rejected))
                print(key,summary,flush=True)
        results.append(summary)
    page = Path(__file__).with_suffix(".html").read_text(encoding="utf8")
    (dst/"Damage.html").write_text(page.replace("__PANELS__","".join(panels)),encoding="utf8")
    (dst/"results.json").write_text(json.dumps(results,indent=2,allow_nan=False))
    for mode in MODES:
        ms = np.array([r[mode]["ms"] for r in results])
        print(mode,"total, median, p95, max ms",ms.sum(),np.median(ms),sorted(ms)[91],ms.max())


if __name__=="__main__":
    run(*(Path(s).resolve(strict=True) for s in sys.argv[1:]))
