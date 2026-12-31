"""Compile the pinned Occidental into one self-contained, offline WebGL file."""
import argparse
from base64 import b64encode
from pathlib import Path
import subprocess
import sys
from native import plan

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def pack(out):
    assets = ROOT / "assets/surfaces"
    html = (WEB / "play.html").read_text(encoding="utf8")
    for name in ("counter.js", "backbar.js", "millwork.js", "structure.js", "flex.js", "building.js", "sim.js", "bounce.js", "light.js", "finish.js", "draw.js", "milestone.js", "input.js"):
        html = html.replace("/*" + name + "*/", (WEB / name).read_text(encoding="utf8"))
    maps = [assets / (surface + "_" + channel + "_1k.jpg")
            for surface in ("wood_table_001", "dry_ground_rocks", "wood_table")
            for channel in ("diff", "nor_gl", "rough")]
    encoded = [b64encode(path.read_bytes()).decode("ascii")
               for path in [*maps, out / "sky.jpg"]]
    html = html.replace("@MAPS@", "','".join(encoded))
    html = html.replace("@DATA@", b64encode((out / "occidental.bin").read_bytes()).decode("ascii"))
    (out / "index.html").write_text(html, encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=ROOT / "out/saloon_b.json")
    parser.add_argument("--out", type=Path, default=ROOT / "out/live")
    parser.add_argument("--repack", action="store_true", help="Reuse an existing compiled scene")
    args = parser.parse_args()
    if not args.repack:
        plan(args.spec)
        subprocess.run(["cargo", "build", "--locked", "--release"], cwd=ROOT, check=True)
        exe = "saltcreek-engine.exe" if sys.platform == "win32" else "saltcreek-engine"
        subprocess.run([ROOT / "target/release" / exe, "live", args.spec, args.out], check=True)
    pack(args.out)
    print(args.out / "index.html")
