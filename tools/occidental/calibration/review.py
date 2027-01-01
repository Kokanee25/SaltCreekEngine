"""Check the actual game passes separately from the linear-light comparison."""
import json
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from counter import review as counter
from fit import LUMA

BASE = [3.4,5.,1.]
GAINS = {"Wood":[.5905,1.0786,1.], "Paper":[1.9676,2.5802,1.]}
KINDS = {"Wood","Paper","Cork","Rye","Pour","TumblerGlass","BottleGlass"}


def bindings(row):
    mode = row["mode"]
    if row["receivers"] != 7 or set(row["settings"]) != KINDS:
        raise ValueError("Missing surface or reflected copy")
    for name, actual in row["settings"].items():
        expected = BASE
        if name in GAINS and mode not in ("before","reset"):
            expected = GAINS[name].copy()
            if mode=="sky":
                expected[1] = 0.
            elif mode=="bounce":
                expected[0] = 0.
        if len(actual)!=3 or not np.allclose(actual,expected,rtol=0,atol=1e-6):
            raise ValueError(f"Unexpected {name} gains for {mode}")


def review(folder):
    data = json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    modes = ("before","after","sky","bounce","reset")
    counter.check(data,"calibration-v1",dict.fromkeys(modes,counter.MODES["after"]))
    counter.check_arc(data,keep_counter=True)
    field = data["field"]
    if (data["quick"] or data["initial"]["rays"]!=512 or field["valid"]!=19177
            or field["checked_values"]!=274560 or not 0<=field["atlas_error"]<.002):
        raise ValueError("Unexpected lighting field")
    matches = {}
    last = 0
    for row in data["shots"]+data["motion"]:
        bindings(row)
        if row["generation"]!=1 or not last<row["field_frame"]<=field["applied_frames"]:
            raise ValueError("Field reset or missing")
        last = row["field_frame"]
        key = row.get("case",row.get("i"))
        state = (last%8,row.get("viewport_draws"),row.get("mirror_draws"))
        if matches.setdefault(key,state)!=state:
            raise ValueError("Sampling or visible draws changed")

    def reference(mode):
        return "after" if mode in ("sky","bounce") else "before"
    images,summary,read = counter.comparison(folder,data,reference)
    for region,view,rect in [("oak","window",np.s_[465:690,830:1180]),("label","pair",np.s_[370:534,445:560])]:
        y = {m:read(view+"-"+m)[rect]@LUMA for m in modes}
        drift = np.abs(y["reset"]-y["before"]).mean()
        sky = (y["after"]-y["bounce"]).mean()
        bounce = (y["after"]-y["sky"]).mean()
        summary[region] = dict(before=float(y["before"].mean()),after=float(y["after"].mean()),
                               drift=float(drift),sky=float(sky),bounce=float(bounce))
        if min(sky,bounce,y["before"].mean()-y["after"].mean())<=2*drift:
            raise ValueError(f"Unresolved response on {region}: {summary[region]}")
    counter.save(folder,data,images,summary,HERE.parent/"irradiance")


if __name__=="__main__":
    review(Path(sys.argv[1]))
