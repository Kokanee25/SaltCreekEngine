"""Calibrate incoming diffuse light in scene-linear units, before material tint."""
from itertools import product
import json
from pathlib import Path
import sys

import numpy as np

LUMA = np.array([.2126,.7152,.0722])
ORIGINAL = np.array([3.4,5.])


def smooth(x):
    x = np.clip(x,0,1)
    return x*x*(3-2*x)


def gather(atlas, pos, normal):
    """Mirror irradiance/light.gdshaderinc up to its optional vessel occlusion."""
    cell = np.clip((pos+.12*normal)*2-.5,0,[25,19,42.999])
    base = np.floor(cell).astype(int)
    frac = cell-base
    values = np.zeros((len(cell),4,4))
    for step in product(range(2),repeat=3):
        w = np.where(step,frac,1-frac).prod(axis=1)
        x,y,z = np.minimum(base+step,[25,19,43]).T
        values += atlas[:,z,y,x].transpose(1,0,2)*w[:,None,None]
    alpha = values[:,0,3]
    coverage = smooth((alpha-.04)/.61)/np.maximum(.25,alpha)
    moment = values[:,2:,:3]/np.maximum(.0001,values[:,2:,3:])
    directional = np.clip(1+1.65*(moment*normal[:,None,:]).sum(axis=2),.08,2.65)
    return values[:,:2,:3]*(directional*coverage[:,None])[:,:,None]


def gains(probes, target, train):
    # Through-origin least squares in linear luminance. Equal weight per station.
    a,b = probes[train]@LUMA,target[train]@LUMA
    if (a*a).sum(axis=0).min() <= 0:
        raise ValueError("Empty training signal")
    return (a*b).sum(axis=0)/(a*a).sum(axis=0)


def metrics(rgb, truth):
    a,b = rgb@LUMA,truth@LUMA
    err = np.log2(np.maximum(a,1e-5)/np.maximum(b,1e-5))
    return dict(stops=float(abs(err).mean()),bias=float(err.mean()),
                p95=float(np.percentile(abs(err),95)),rgb_mae=float(abs(rgb-truth).mean()),
                mean=float(a.mean()),target=float(b.mean()))


def chart(filename, region, test, truth, old, fitted):
    """Same linear-light scale per row. Each rectangle is a validation station."""
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1100" width="1000" height="1100">',
             '<rect width="100%" height="100%" fill="#191714"/>',
             '<g font-family="system-ui,sans-serif" fill="#f6ede2">']
    def label(x,y,size,text,color="#f6ede2"):
        parts.append(f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}">{text}</text>')
    label(40,56,21,"THE OCCIDENTAL    /    LIGHTING 05","#deb47c")
    label(40,120,46,"One bounce of daylight")
    label(40,166,22,"312 held-out measurements of incoming light before surface tint.")
    for i,title in enumerate(["Lighting 04","Calibrated","Path trace"]):
        label(40+316*i,234,28,title)
    for name,cols,rows,top in [("oak",12,18,301),("label",24,4,838)]:
        mask = test & (region==name)
        series = [(a[mask,1]@LUMA).reshape(rows,cols) for a in (old,fitted,truth)]
        peak = max(x.max() for x in series)
        label(40,top-15,20,"OAK   /   TOP VIEW" if name=="oak" else "LABEL   /   UNWRAPPED","#deb47c")
        step = 288/cols
        height = 24 if name=="oak" else 25
        for k,values in enumerate(series):
            for y,x in np.ndindex(values.shape):
                amount = (values[y,x]/peak)**.5
                color = "rgb(%d,%d,%d)" % tuple(np.array([255,221,164])*amount)
                parts.append(f'<rect x="{40+316*k+step*x}" y="{top+height*y}" width="{step}" height="{height}" fill="{color}"/>')
        label(40,top+rows*height+32,19,f"Shared scale for this row, dark to bright    0 – {peak:.5f}   (linear luminance)")
    label(40,1039,20,"Square-root display curve. Each cell represents one sample site.")
    label(40,1071,20,"The smoother middle column misses local variation in the reference.")
    parts.append("</g></svg>")
    filename.write_text("".join(parts),encoding="utf8")


def evaluate(folder):
    replay = json.loads((folder/"replay.json").read_text())
    if (not replay["match"] or replay["members"]!=7025 or replay["solid"]!=544755
            or replay["remaining"]!=544709 or replay["intact"]["valid"]!=19177
            or not 0<=replay["intact"]["atlas_error"]<.002 or len(replay["changes"])!=6
            or not all(r["members"]==1 and r["retraced"]==3405 and r["repeat"] for r in replay["changes"])):
        raise ValueError("Replay diverged")
    timings = replay["gpu_ms"]
    stats = {}
    for key in ("board","full"):
        samples = [timings[key+str(i)] for i in range(1,6)]
        if not all(np.isfinite(x) and x>0 for x in samples):
            raise ValueError("Invalid timestamp")
        stats[key] = [float(np.median(samples)),max(samples)]
    ref = json.loads((folder/"matched.json").read_text())
    rows = ref["stations"]
    if len(rows)!=624 or ref["paths_per_run"]!=16384 or ref["solids"]!=6939:
        raise ValueError("Incomplete reference")
    runs = np.array([r["runs"] for r in rows])
    pos,normal = [np.array([r[k] for r in rows]) for k in ("p","n")]
    test = np.array([r["test"] for r in rows])
    region = np.array([r["region"] for r in rows])
    if (runs.shape!=(624,2,2,3) or not np.isfinite(runs).all() or runs.min()<0 or
            not np.allclose(np.linalg.norm(normal,axis=1),1) or test.sum()!=312):
        raise ValueError("Bad reference")
    values = np.fromfile(folder/"field.f16",dtype="<f2").astype(float).reshape(4,44,20,26,4)
    if not np.isfinite(values).all() or values[0,...,3].sum()!=19177:
        raise ValueError("Bad GPU field")
    probes = gather(values,pos,normal)
    target = runs.mean(axis=1)
    fit = np.zeros((len(rows),2))
    report = dict(gains={},gpu_ms=stats)
    for name, count in [("oak",216),("label",96)]:
        mask = region==name
        if mask.sum()!=count*2 or (mask&test).sum()!=count:
            raise ValueError("Bad receiver split")
        train = mask&~test
        if set(map(tuple,pos[train])) & set(map(tuple,pos[mask&test])):
            raise ValueError("Reused station")
        value = gains(probes,target,train).round(4)
        fit[mask] = value
        report["gains"][name] = value.tolist()
    for name,mask in [("train",~test),("holdout",test),("oak",test&(region=="oak")),
                      ("label",test&(region=="label"))]:
        result = {}
        for key,j in [("sky",0),("bounce",1),("total",2)]:
            def select(a):
                return a[mask].sum(axis=1) if j==2 else a[mask,j]
            truth = select(target)
            result[key] = dict(original=metrics(select(probes*ORIGINAL[:,None]),truth),
                               calibrated=metrics(select(probes*fit[:,:,None]),truth),
                               replicate=metrics(select(runs[:,0]),select(runs[:,1])))
        report[name] = result
    chart(folder/'Bounce.svg',region,test,target,probes*ORIGINAL[:,None],probes*fit[:,:,None])
    return report


if __name__=="__main__":
    root = Path(sys.argv[1])
    stats = evaluate(root)
    (root/"fit.json").write_text(json.dumps(stats,indent=2),encoding="utf8")
    print("Sky, bounce gains",stats["gains"])
    for group in ("train","holdout","oak","label"):
        for term, data in stats[group].items():
            print(group,term,"stops, bias, rgb MAE, mean",
                  [[round(row[k],6) for k in ("stops","bias","rgb_mae","mean")] for row in data.values()])
