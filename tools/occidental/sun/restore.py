"""Check whether omitted exterior members changed any captured solar values."""
import json
from pathlib import Path
import shutil
import subprocess
import sys

import numpy as np

from review import restore


def run(godot, engine, root):
    late = json.loads((root/"late"/"scene.json").read_text())
    replay = Path(__file__).resolve().parents[1]/"calibration"/"replay.gd"
    for name in ("board","slot","breach"):
        folder = root/name
        scene = json.loads((folder/"scene.json").read_text())
        restored,count = restore(late,scene)
        if not count:
            continue
        dest = folder/"restored"
        dest.mkdir()
        (dest/"scene.json").write_text(json.dumps(restored),encoding="utf8")
        shutil.copyfile(folder/"samples.bin",dest/"samples.bin")
        subprocess.run([engine,"sun-reference",dest],check=True)
        subprocess.run([godot,"--windowed","--resolution","640x360","--disable-vsync",
                        "--rendering-driver","vulkan","--audio-driver","Dummy","--log-file",
                        dest/"check.log","--script",replay,"--",dest/"scene.json",dest,"--gather"],
                       cwd=dest,check=True)
        for key in ("traced","voxel","gather"):
            a,b = [np.fromfile(p/(key+".bin"),"<f4") for p in (folder,dest)]
            print(name,count,key,"maximum difference",np.max(abs(a-b)),flush=True)


if __name__=="__main__":
    run(*(Path(p).resolve(strict=True) for p in sys.argv[1:]))
