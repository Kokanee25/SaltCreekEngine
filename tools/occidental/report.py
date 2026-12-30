"""Validate one matched capture and lay out its unchanged frames for a phone."""
import json
import sys
from pathlib import Path
from math import isfinite
from statistics import median
from PIL import Image, ImageChops, ImageStat
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor

SCENES = {
    "noon": ("Midday", "12:00", "Check the stove feet, chair legs and the deep shade below the gallery."),
    "gold": ("Late sun", "17:45", "Follow the low light across the card tables. Can you still read the wood grain?"),
    "cloud": ("Overcast study", "12:00", "Same view as midday. Direct sun is muted and window light cooled in both views."),
    "lamps": ("Oil lamps", "21:30", "Look at the bar top and the shelves. Do the highlights feel like lamplight?"),
    "breach": ("Broken wall", "17:00", "Look through the opening, then at the edges of the shadows and the dust inside."),
}


def measure(folder, report):
    result = {}
    rows = report["shots"]
    samples = 2 if report.get("software") else 10
    if len(rows) != 15 or report["members"] != 7025 or report["size"] != [1280, 720]:
        raise ValueError("Expected five full A / B / reset sets in the furnished saloon")
    for key, (_, clock, _) in SCENES.items():
        shots = [r for r in rows if r["case"] == key]
        if [r["mode"] for r in shots] != ["A", "B", "reset"]:
            raise ValueError(f"Incomplete sequence for {key}")
        a, b, reset = shots
        h, m = map(int, clock.split(":"))
        if a["hour"] != h + m / 60 or not a["view"] or not 0 < a["fov"] < 180:
            raise ValueError(f"Wrong time or camera for {key}")
        if key in ("cloud", "breach"):
            ref = result["noon" if key == "cloud" else "gold"]["shots"][0]
            if (a["view"], a["fov"]) != (ref["view"], ref["fov"]):
                raise ValueError(f"Wrong reference angle for {key}")
        for prop in ("view", "fov", "broken", "hour"):
            if len({s[prop] for s in shots}) != 1:
                raise ValueError(f"Unmatched {prop} for {key}")
        if bool(a["broken"]) != (key == "breach") or not b["pools"] or a["pools"] or reset["pools"]:
            raise ValueError(f"Scene setup failed for {key}")
        if a["edits"] != reset["edits"] or a["edits"] >= b["edits"]:
            raise ValueError(f"Lighting was not restored for {key}")
        frames = []
        for s in shots:
            if (len(s["frame_ms"]) != samples or s["draws"] <= 0 or
                    any(t <= 0 or not isfinite(t) for t in s["frame_ms"])):
                raise ValueError(f"Invalid timing or draw count for {key}")
            with Image.open(folder / f"{key}-{s['mode']}.png") as im:
                if list(im.size) != report["size"] or ImageStat.Stat(im).stddev[0] < 3:
                    raise ValueError(f"Invalid image for {key}")
                frames.append(im.convert("RGB"))
            s["median_ms"] = round(median(s["frame_ms"]), 2)
        def difference(im):
            return round(sum(ImageStat.Stat(ImageChops.difference(frames[0], im)).mean) / 3, 3)
        change, drift = difference(frames[1]), difference(frames[2])
        if change == 0:
            raise ValueError(f"No visible treatment for {key}")
        if drift >= change:
            raise ValueError(f"Reset drift obscures the lighting change for {key}")
        result[key] = {"change": change, "drift": drift, "clear": change > 2 * drift, "shots": shots}
    return result


def make_pdf(folder, report, results):
    paper, ink, gold, grey = "#F5EADB", "#191713", "#EABB76", "#C2B9A9"
    c = canvas.Canvas(str(folder / "Occidental.pdf"), pagesize=(390, 766), pageCompression=1)
    c.setTitle("The New Occidental | Five lighting comparisons")
    c.setAuthor("SaltCreekEngine")

    def text(x, top, value, font="Helvetica", size=12, color=paper, right=False):
        c.setFillColor(HexColor(color))
        c.setFont(font, size)
        (c.drawRightString if right else c.drawString)(x, 766-top, value)

    def line(top):
        c.setStrokeColor(HexColor("#554C40"))
        c.setLineWidth(.6)
        c.line(15, 766-top, 375, 766-top)

    def page(index, title, note):
        c.setFillColor(HexColor(ink))
        c.rect(0, 0, 390, 766, fill=1, stroke=0)
        text(15, 25, "SALT CREEK    /    THE NEW OCCIDENTAL", "Helvetica-Bold", 10, gold)
        text(375, 25, f"{index:02d}   /   06", "Helvetica-Bold", 10, grey, True)
        line(37)
        text(15, 72, title, "Times-Bold", 30)
        text(375, 70, note, "Helvetica-Bold", 13, gold, True)

    def para(top, body, size=13, color=grey):
        words = []
        for w in body.split():
            if c.stringWidth(" ".join(words+[w]), "Helvetica", size) > 355:
                text(15, top, " ".join(words), size=size, color=color)
                words = []
                top += size+4
            words.append(w)
        text(15, top, " ".join(words), size=size, color=color)
        return top

    for i, (key, (title, clock, note)) in enumerate(SCENES.items(), 1):
        group = results[key]
        page(i, title, clock)
        para(96, note)
        for j, mode in enumerate(("A", "B")):
            top = 145 + j*247
            text(15, top, mode, "Helvetica-Bold", 14, gold)
            text(36, top, ("Western", "Experimental lighting")[j], "Helvetica-Bold", 13)
            count = group["shots"][j]["draws"]
            text(375, top, f"{count:,} draws", "Helvetica", 11, grey, True)
            c.drawImage(str(folder / f"{key}-{mode}.png"), 0, 766-top-10-219.375, 390, 219.375)
        line(648)
        text(15, 672, "CHECK THE DIFFERENCE", "Helvetica-Bold", 10, gold)
        text(15, 695, f"A to B   {group['change']:.2f}     /     A to reset   {group['drift']:.2f}", "Helvetica-Bold", 14)
        para(717, "Mean RGB change out of 255. " + ("The lighting change exceeds twice the reset drift." if group["clear"] else "Reset drift is substantial. Treat the comparison with caution."), 12)
        c.showPage()

    page(6, "Reading the test", "BUILD 9079")
    para(103, "Both views use Western in Godot 4.7.2. A uses the reference lighting for the scene. B adjusts ambient fill, contact shading and indirect light, then adds shadowed lights at the windows or oil lamps.")
    para(203, "The camera and game state stay fixed for each pair. A third image restores the original lights. Its difference from A estimates motion and rendering noise. Larger changes do not mean better lighting.")
    line(290)
    text(15, 315, "MEDIAN FRAME INTERVAL   /   MILLISECONDS", "Helvetica-Bold", 11, gold)
    text(15, 340, "Scene", "Helvetica-Bold", 12)
    for x, label in [(197, "A"), (278,"B"), (375,"Reset")]:
        text(x,340,label,"Helvetica-Bold",12,right=True)
    for n, (key, group) in enumerate(results.items()):
        top = 364 + 23*n
        text(15,top,SCENES[key][0],size=12)
        for x, row in zip((197,278,375), group["shots"]):
            text(x,top,f"{row['median_ms']:.1f}", "Courier", 12, right=True)
    line(477)
    text(15,502,"TEST CONDITIONS", "Helvetica-Bold",11,gold)
    device = report["device"]
    para(526, f"{device}  /  {report['size'][0]} x {report['size'][1]}  /  Forward+")
    para(572, f"{report['members']:,} structural pieces. The last scene breaks {results['breach']['shots'][0]['broken']} of them. Late sun and broken wall hide patrons for a clear view. Overcast changes the light only. The weather stays the same.")
    frames = "two" if report.get("software") else "ten"
    para(655, f"Each timing covers {frames} paused frames. The figures describe this renderer and machine only. A software Vulkan run measures CPU rendering. It cannot predict gaming GPU performance.")
    text(15,745,"No Unreal or Lumen render is included.", "Helvetica-Bold", 12, gold)
    c.showPage()
    c.save()


def main(folder):
    data = json.loads((folder / "metrics.json").read_text(encoding="utf-8"))
    results = measure(folder, data)
    make_pdf(folder, data, results)
    data["comparison"] = {k: {a:b for a,b in v.items() if a != "shots"} for k,v in results.items()}
    (folder / "metrics.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
    summary = ["**A** uses Western lighting. **B** adds shadowed pools and adjusts fill and occlusion.",
               "", "Scene | A to B | Reset drift", "---|---:|---:"]
    for key, row in results.items():
        summary.append(f"{SCENES[key][0]} | {row['change']:.2f} | {row['drift']:.2f}")
    summary.extend(["", "Mean absolute RGB change on a 0 to 255 scale. Higher values indicate more change, not higher quality.",
                    "", "Godot 4.7.2, Western build 9079. No Unreal comparison. Device was " + data["device"] + "."])
    (folder / "results.md").write_text("\n".join(summary)+"\n", encoding="utf-8")
    print("\n".join(summary))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
