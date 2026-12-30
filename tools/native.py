"""Fetch only the published plan and run the independent Rust renderer."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import platform
import subprocess
from urllib.request import urlopen

URL = "https://raw.githubusercontent.com/Kokanee25/Western/48771c87521ea36c6cbe2d0c61bff7d2ce4d58ab/config/buildings/saloon_b.json"
DIGEST = "352ca1d201d7ecf4fbd0fc8673656a669cb0ab06dfd4516a519f5c00571f69d6"
SHOTS = {
    "saloon": "Saloon floor",
    "last-light": "Late sun",
    "lamplight": "Oil lamps",
    "street": "Street entrance",
    "gallery": "From the gallery",
}


def plan(path):
    if path.is_file():
        data = path.read_bytes()
    else:
        with urlopen(URL, timeout=60) as source:
            data = source.read()
    if sha256(data).hexdigest() != DIGEST:
        raise ValueError("Expected Western 9079's original saloon_b.json")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def verify(out, width, samples):
    from PIL import Image, ImageStat, ImageChops
    report = json.loads((out / "native.json").read_text())
    size = (width, (width * 9 + 8) // 16)
    count = report["primitives"]
    if (report["building"] != "saloon_b" or count < 3000 or report["bvh_nodes"] != 2*count-1
            or report["light_count"] < 10 or report["samples_per_pixel"] != samples
            or tuple(report["dimensions"]) != size or report["renderer"] != "SaltCreekEngine Vulkan"):
        raise ValueError("Unexpected scene, renderer or sampling settings")
    if [row["image"] for row in report["shots"]] != [f"{key}.jpg" for key in SHOTS]:
        raise ValueError("Missing or reordered camera")
    seen = []
    for name in SHOTS:
        path = out / f"{name}.jpg"
        with Image.open(path) as im:
            im.load()
            if im.format != "JPEG" or im.size != size or path.stat().st_size > 950_000:
                raise ValueError(f"Invalid phone file for {name}")
            plane = im.convert("L")
            stat = ImageStat.Stat(plane)
            if stat.stddev[0] < 12 or not 15 < stat.mean[0] < 235:
                raise ValueError(f"Check exposure for {name}")
            if any(ImageStat.Stat(ImageChops.difference(plane, prev)).mean[0] < 5 for prev in seen):
                raise ValueError(f"Duplicate shot {name}")
            seen.append(plane)
    info = (f"{count:,} solids · {report['light_count']} light sources · "
            f"{report['scene_buffer_bytes']:,} bytes for the three scene buffers. "
            "This excludes process memory, frame buffers and driver allocations.")
    notes = [
        "The New Occidental · standalone Vulkan study", "",
        "Open any image individually. Both the measurements and the JPEGs come from one native run.",
        "", f"{width} × {size[1]} · {samples} samples per pixel · {report['adapter']}", "", info, "",
        "The renderer reads Western's published floor plan and builds its own surfaces and furniture. "
        "There are no actors or surrounding town in this study. The light and materials are experimental.",
        "", "Timings include GPU work and readback on this runner. Software Vulkan timings cannot predict gameplay FPS.",
    ]
    (out / "notes.md").write_text("\n".join(notes)+"\n", encoding="utf8")
    print(info)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--spec", type=Path, default=Path("out/saloon_b.json"))
    p.add_argument("--output", type=Path, default=Path("out/native"))
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--samples", type=int, default=8)
    p.add_argument("--verify", action="store_true", help="Check the five JPEGs with Pillow")
    args = p.parse_args()
    plan(args.spec)
    subprocess.run(["cargo", "build", "--release", "--locked"], check=True)
    binary = Path("target/release/saltcreek-engine" + (".exe" if platform.system() == "Windows" else ""))
    subprocess.run([str(binary.resolve()), "render", str(args.spec), str(args.output),
                    str(args.width), str(args.samples)], check=True)
    if args.verify:
        verify(args.output, args.width, args.samples)
