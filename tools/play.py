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
    for name in ("sim.js", "draw.js", "input.js"):
        html = html.replace("/*" + name + "*/", (WEB / name).read_text(encoding="utf8"))
    for key, path in {
        "DATA": out / "occidental.bin", "SKY": out / "sky.jpg",
        "WOOD": assets / "wood_table_001_diff_1k.jpg",
        "SOIL": assets / "dry_ground_rocks_diff_1k.jpg",
    }.items():
        html = html.replace("@" + key + "@", b64encode(path.read_bytes()).decode("ascii"))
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
