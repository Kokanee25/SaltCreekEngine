"""Verify the CPU study outputs before publishing the phone gallery."""
from pathlib import Path
import json
import sys
from PIL import Image, ImageStat, ImageChops


def verify(root, width, samples):
    report = json.loads((root / "study.json").read_text())
    dims = (width, (width * 2 + 1) // 3)
    if (report["renderer"] != "SaltCreekEngine CPU reference"
            or tuple(report["size"]) != dims or report["samples"] != samples
            or report["counter_mm"] != [1000, 1000]):
        raise ValueError("Unexpected reference scene settings")
    rows = report["shots"]
    if [r["image"] for r in rows] != ["whiskey.jpg", "bar.jpg", "detail.jpg"]:
        raise ValueError("Missing study view")
    if not 290 <= sum(c*c for c in rows[0]["eye_mm"])**0.5 <= 320:
        raise ValueError("Expected a close-up from about 30 cm to the base centre")
    seen = []
    for row in rows:
        path = root / row["image"]
        with Image.open(path) as im:
            im.load()
            if im.format != "JPEG" or im.size != dims or path.stat().st_size > 950_000:
                raise ValueError(f"Invalid phone image {path.name}")
            luma = im.convert("L")
            stat = ImageStat.Stat(luma)
            if not 15 < stat.mean[0] < 225 or stat.stddev[0] < 15:
                raise ValueError(f"Check exposure in {path.name}")
            for prev in seen:
                if ImageStat.Stat(ImageChops.difference(luma, prev)).mean[0] < 5:
                    raise ValueError(f"Duplicate camera {path.name}")
            seen.append(luma)
        print(path.name, path.stat().st_size, "bytes", round(row["seconds"], 1), "seconds")


if __name__ == "__main__":
    verify(Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]))
