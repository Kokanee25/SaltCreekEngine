"""Assemble a private Shadow test. No upload, credentials or install step."""
from pathlib import Path
import argparse
import hashlib
import os
import shutil
import subprocess
import zipfile

HERE = Path(__file__).resolve().parent
RUNTIME = {
    "Godot_v4.7.2-stable_win64_console.exe":"c8f0a6bc45a19b33541501e57f6f7cd972ab18453743266339d495cbbe846643",
    "SaltCreek.exe":"d6225cf156934fd0964d996a091934fc191f792adcaa4021bd3e9797912c8222",
    "saltcreek_native.dll":"8c58576b18db77c5a6f3a29e898bb1d149d66729e8634b0e95e7055ffeef2c12",
    "Godot_v4.7.2-stable_win64.exe":"ab1824f85bfd8e0e4128182c000c4003a3e042245b2967848d089b2a04b22424",
}
SOURCES = ["gate/gate.gd","gate/measure.gd","gate/blind.html","sun/study.gd","daylight/field.gd",
           "daylight/resolve.glsl","daylight/trace.glsl","daylight/temporal.glsl","daylight/gather.glsl"]


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda:f.read(1024*1024),b""):
            h.update(block)
    return h.hexdigest()


def build(source, dest, pack):
    stage = dest/"Shadow"
    runtime = stage/"Runtime"
    runtime.mkdir(exist_ok=True,parents=True)
    compiler = Path(os.environ["WINDIR"])/"Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([compiler,"/nologo","/optimize+","/target:exe","/r:System.Web.Extensions.dll",
                    "/out:"+str(stage/"Lighting11.exe"),HERE/"Gate.cs"],check=True)
    for name, expected in RUNTIME.items():
        file = runtime/name
        if not file.exists():
            shutil.copyfile(source/name,file)
        if digest(file)!=expected:
            raise ValueError("Unexpected input "+name)
    for name in SOURCES:
        file = runtime/name
        file.parent.mkdir(exist_ok=True)
        shutil.copyfile(HERE.parent/name,file)
    subprocess.run([runtime/"Godot_v4.7.2-stable_win64.exe","--headless","--script",HERE/"credits.gd",
                    "--",runtime/"Godot.txt"],check=True,timeout=90)
    if not pack:
        return
    # Explicit allowlist. Never include profiles, results, logs or captures.
    with zipfile.ZipFile(dest/"Lighting11-Shadow.zip","x",zipfile.ZIP_DEFLATED,compresslevel=1) as z:
        z.write(stage/"Lighting11.exe","Lighting11.exe")
        for name in [*RUNTIME,*SOURCES,"Godot.txt"]:
            z.write(runtime/name,"Runtime/"+name)


if __name__=="__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source",type=Path)
    ap.add_argument("destination",type=Path)
    ap.add_argument("--zip",action="store_true")
    a = ap.parse_args()
    build(a.source.resolve(),a.destination.resolve(),a.zip)
