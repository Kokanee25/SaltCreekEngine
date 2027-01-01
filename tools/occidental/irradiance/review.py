"""Audit the daylight receiver study and build a private, offline review."""
import json
import math
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from counter import review as counter

WEIGHTS = {
    "before": (0,0,0), "zero": (0,0,0), "reset": (0,0,0),
    "sky": (3.4,0,1), "bounce": (0,5,1), "after": (3.4,5,1), "open": (3.4,5,0),
}
PILOT = {"low": (2,3.2,1), "high": (4.8,6.8,1)}


def check(data):
    weights = WEIGHTS | PILOT if data["quick"] else WEIGHTS
    counter.check(data, "irradiance-v1", dict.fromkeys(weights, counter.MODES["after"]))
    draws = {}
    phase = {}
    for row in data["shots"]:
        counts = (row["viewport_draws"], row["mirror_draws"])
        if counts[0] <= 0 or draws.setdefault(row["case"], counts) != counts:
            raise ValueError("Visible draws changed within a view")
        sample = row["field_frame"] % 8
        if phase.setdefault(row["case"], sample) != sample:
            raise ValueError("Subpixel sample phase changed within a view")
    if not data["quick"]:
        counter.check_arc(data, keep_counter=True)
    initial, field = data["initial"], data["field"]
    if (initial["probes"] != 22880 or initial["atlas_bytes"] != 732160
            or initial["rays"] != (256 if data["quick"] else 512)
            or field["generation"] != 1 or field["retraced"] != initial["probes"]
            or not 0 < field["valid"] <= initial["probes"] or field["checked_values"] != 274560
            or not 0 <= field["atlas_error"] < .002
            or not 0 < field["sky_fraction"] < 1 or not 0 < field["green_bounce"] < 1):
        raise ValueError("Missing or corrupt GPU field")
    previous = 0
    for row in data["shots"] + data.get("motion", []):
        mode = row["mode"]
        if (row["receivers"] != (0 if mode in ("before","reset") else 7)
                or row["generation"] != 1 or not previous < row["field_frame"] <= field["applied_frames"]
                or len(row["weights"]) != 3 or not all(math.isclose(a,b,abs_tol=1e-6)
                    for a,b in zip(row["weights"], weights[mode]))):
            raise ValueError("Wrong materials, contribution or field lifetime")
        previous = row["field_frame"]


def controls(read, summary):
    # Signed display-code changes in fixed crops. The wall of the bottle
    # sits above the second crop, which crosses both contact shadows.
    for name, view, crop in [
        ("label", "pair", np.s_[370:534,445:560]),
        ("feet", "pair", np.s_[588:692,380:880]),
        ("oak", "window", np.s_[465:690,830:1180]),
        ("pour", "window", np.s_[412:480,555:720]),
    ]:
        def luma(mode):
            return read(view+"-"+mode)[crop] @ np.array([.2126,.7152,.0722])
        base = luma("before")
        after = luma("after")
        drift = max(float(np.abs(luma(m)-base).mean()) for m in ("zero","reset"))
        diffs = dict(mean_before=float(base.mean()), mean_after=float(after.mean()), drift=drift,
                     sky=float((after-luma("bounce")).mean()), bounce=float((after-luma("sky")).mean()),
                     blocked=float((luma("open")-after).mean()))
        summary.setdefault("regions", {})[name] = diffs
        if name in ("label","oak") and min(diffs["sky"],diffs["bounce"]) <= max(.1,2*drift):
            raise ValueError(f"Daylight did not separate from controls at {name}: {diffs}")
        if name == "feet" and diffs["blocked"] <= max(.05,2*drift):
            raise ValueError(f"Missing contact shading: {diffs}")


def review(folder):
    data = json.loads((folder/"metrics.json").read_text(encoding="utf8"))
    check(data)
    if data["quick"]:
        print("Validated diagnostic controls")
        return
    def reference(mode):
        return "after" if mode in ("sky","bounce","open") else "before"
    images, summary, read = counter.comparison(folder, data, reference)
    controls(read, summary)
    counter.save(folder, data, images, summary, HERE)


if __name__ == "__main__":
    review(Path(sys.argv[1]))
