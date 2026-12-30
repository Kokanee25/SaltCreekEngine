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
    "counter": "Brass, glass and wood",
    "road": "Wagon ruts at wheel height",
}
EXTERIORS = {"street.jpg", "road.jpg"}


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
    if (report["probe_grid"] != [22, 12, 23] or report["probe_buffer_bytes"] != 2 * 6072 * 64
            or not 0 < report["grove_primitives"] < count
            or any(row["bounce_count"] != (0 if row["image"] in EXTERIORS else 2) for row in report["shots"])
            or any(row["diffuse_bounce"] != (row["image"] not in EXTERIORS) for row in report["shots"])):
        raise ValueError("Unexpected probe grid or lighting mode")
    if report["material_layers"] != 7 or report["material_texture_bytes"] != 7 * 1398100:
        raise ValueError("Expected seven complete 512-pixel RGBA8 mip chains")
    if report["environment_bytes"] != 2048 * 1024 * 4:
        raise ValueError("Unexpected daylight panorama size")
    faces = report["triangle_count"]
    if not 0 < report['road_triangles'] < faces:
        raise ValueError('Missing road mesh')
    if not 0 < faces < count or report["triangle_bytes"] != faces*48:
        raise ValueError("Missing mesh or unexpected triangle layout")
    if report["scene_buffer_bytes"] != count*64 + (2*count-1)*32 + report["light_count"]*16 + faces*48:
        raise ValueError("Unexpected GPU scene buffer count")
    for row in report["shots"]:
        close = row["image"] == "counter.jpg"
        if row["samples"] != (min(32, 2*samples) if close else samples) or (row["lens_focus_m"] > 0) != close:
            raise ValueError("Unexpected sample count or lens setting")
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
    info = (f"{count-faces:,} analytic shapes · {faces:,} triangles · {report['light_count']} light sources · "
            f"{report['scene_buffer_bytes']:,} bytes for the four scene buffers. "
            f"The light grid adds {report['probe_buffer_bytes']:,} bytes and "
            f"the seven texture layers add {report['material_texture_bytes']:,} bytes including mipmaps. "
            f"The panorama uses {report['environment_bytes']:,} bytes. "
            "This excludes process memory, frame buffers and driver allocations.")
    notes = [
        "The New Occidental · standalone Vulkan study", "",
        "Open the new low road view to see the wheel ruts. The other six views are paired with "
        "the previous study. Compare the painted siding, wooden steps and reflections on the bar. "
        "The numbers below describe the new images.",
        "", "Surface maps from [Poly Haven](https://polyhaven.com/license) · "
        "[sources and credits](https://github.com/Kokanee25/SaltCreekEngine/tree/main/assets/surfaces)",
        "", f"{width} × {size[1]} · {samples} samples per pixel ({min(32,2*samples)} at the counter) · {report['adapter']}", "", info, "",
        "The renderer reads Western's published floor plan and builds its own surfaces and furniture. "
        "The interiors use two diffuse bounces at 6,072 lighting probes. Thin walls can leak light. "
        "There are no actors or surrounding town in this static study.",
        "", "Timings include GPU work and readback on this runner. Software Vulkan timings cannot predict gameplay FPS.",
    ]
    (out / "notes.md").write_text("\n".join(notes)+"\n", encoding="utf8")
    print(info)


def check_bounce(binary, spec):
    """Measure the effect of the probe pass with identical camera and sampling."""
    from PIL import Image, ImageStat, ImageChops
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as tmp:
        on, single, off = [Path(tmp) / key for key in ("on", "single", "off")]
        for out, flags, expected in [(on, [], 2), (single, ["--single"], 1), (off, ["--direct"], 0)]:
            subprocess.run([str(binary), "render", str(spec), str(out), "320", "2", *flags], check=True)
            report = json.loads((out / "native.json").read_text())
            for row in report["shots"]:
                if row["bounce_count"] != (0 if row["image"] in EXTERIORS else expected):
                    raise ValueError("Wrong control mode")
        for name in SHOTS:
            def load(folder):
                with Image.open(folder / f"{name}.jpg") as im:
                    return im.convert("RGB")
            direct, first, second = map(load, (off, single, on))
            def delta(a, b):
                return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3
            initial = delta(direct, first)
            extra = delta(first, second)
            gain = ImageStat.Stat(second.convert("L")).mean[0] - ImageStat.Stat(first.convert("L")).mean[0]
            print(f"{name} mean absolute RGB change /255, first {initial:.3f}, "
                  f"second {extra:.3f}, second mean luma gain {gain:.3f}")
            if f"{name}.jpg" in EXTERIORS:
                if initial or extra:
                    raise ValueError(f"{name} changed with interior lighting")
            elif initial < 0.5 or extra < 0.02 or gain <= 0:
                raise ValueError(f"Unexpected lighting control result for {name}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--spec", type=Path, default=Path("out/saloon_b.json"))
    p.add_argument("--output", type=Path, default=Path("out/native"))
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--samples", type=int, default=8)
    p.add_argument("--verify", action="store_true", help="Check the seven JPEGs with Pillow")
    args = p.parse_args()
    plan(args.spec)
    subprocess.run(["cargo", "build", "--release", "--locked"], check=True)
    binary = Path("target/release/saltcreek-engine" + (".exe" if platform.system() == "Windows" else ""))
    subprocess.run([str(binary.resolve()), "render", str(args.spec), str(args.output),
                    str(args.width), str(args.samples)], check=True)
    if args.verify:
        verify(args.output, args.width, args.samples)
        check_bounce(binary.resolve(), args.spec)
