"""Run the Occidental benchmark against a verified Western release, isolated from player saves."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("godot", type=Path, help="Godot 4.7.2 editor executable alongside the native library")
    ap.add_argument("pack", type=Path, help="Western build-9079 executable with embedded pack")
    ap.add_argument("output", type=Path)
    labs = ap.add_mutually_exclusive_group()
    labs.add_argument("--daylight", action="store_true", help="Run the geometry-driven daylight lab")
    labs.add_argument("--motion", action="store_true", help="Run the camera and incremental lighting checks")
    labs.add_argument("--surfaces", action="store_true", help="Compare the same bar with material and light changes isolated")
    labs.add_argument("--barware", type=Path, help="Compare the original and new whiskey pair using a built kit directory")
    labs.add_argument("--optics", type=Path, help="Test room reflections and refraction against the existing barware shader")
    labs.add_argument("--counter", type=Path, help="Compare the rebuilt counter with the original below the Glass 02 pair")
    labs.add_argument("--irradiance", type=Path, help="Test direction and bounced daylight with the Counter 01 kit")
    labs.add_argument("--calibrated", type=Path, help="Compare Lighting 04 against the fitted diffuse gains with the Counter 01 kit")
    labs.add_argument("--sun", type=Path, help="Lighting 06 with the locally built saltcreek-engine reference executable")
    labs.add_argument("--gather", type=Path, help="Lighting 07 surface gather and Rust reference executable")
    labs.add_argument("--temporal", type=Path, help="Lighting 08 walkthrough and Rust reference executable")
    labs.add_argument("--adaptive", type=Path, help="Lighting 09 paired walkthrough and Rust reference executable")
    modes = ap.add_mutually_exclusive_group()
    modes.add_argument("--quick", action="store_true", help="Low resolution diagnostic pass")
    modes.add_argument("--software", action="store_true", help="Full-size visual checks with short sampling for CPU rendering")
    args = ap.parse_args()
    if args.adaptive:
        args.temporal = args.adaptive
    if args.temporal:
        if args.quick:
            ap.error("The walkthrough requires full resolution")
        args.sun = args.temporal
    if args.gather:
        args.sun = args.gather
    if args.calibrated:
        if args.quick:
            ap.error("Calibration is for the 512-path field only")
        args.irradiance = args.calibrated
    kit = args.barware or args.optics or args.counter or args.irradiance
    args.daylight = args.daylight or args.motion or args.surfaces or bool(kit or args.sun)
    if args.daylight and args.software:
        ap.error("Daylight requires a Forward+ device. Use --quick for a short run.")
    if args.daylight:
        from importlib.util import find_spec
        if not all(find_spec(module) for module in ("PIL", "numpy")):
            ap.error("The daylight comparison requires Pillow and NumPy")
    dest = args.output.resolve()
    dest.mkdir(exist_ok=True, parents=True)
    if any(dest.glob("*.png")) or (dest / "metrics.json").exists():
        ap.error("Use a fresh output directory to avoid mixing runs")
    exe, pack = args.godot.resolve(strict=True), args.pack.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="occidental-") as home:
        env = dict(os.environ, APPDATA=home, LOCALAPPDATA=home, XDG_DATA_HOME=home,
                   XDG_CONFIG_HOME=home, XDG_CACHE_HOME=home, OCC_OUTPUT=str(dest),
                   OCC_QUICK="1" if args.quick else "0", OCC_SOFTWARE="1" if args.software else "0")
        env["OCC_DAYLIGHT"] = str(HERE / "daylight") if args.daylight else ""
        env["OCC_MOTION"] = "1" if args.motion else "0"
        env["OCC_GATHER"] = "1" if args.gather else "0"
        env["OCC_ADAPTIVE"] = "1" if args.adaptive else "0"
        env["OCC_TEMPORAL"] = "1" if args.temporal else "0"
        env["OCC_SUN"] = str(args.sun.resolve(strict=True)) if args.sun else ""
        env["OCC_SURFACES"] = "1" if args.surfaces else "0"
        env["OCC_BARWARE"] = str(kit.resolve(strict=True)) if kit else ""
        study = "irradiance" if args.irradiance else "counter" if args.counter else "glass"
        env["OCC_IRRADIANCE"] = str(HERE / study) if args.irradiance else ""
        env["OCC_CALIBRATED"] = "1" if args.calibrated else "0"
        env["OCC_OPTICS"] = str(HERE / ("counter" if args.irradiance else study)) if kit and not args.barware else ""
        cmd = [str(exe), "--main-pack", str(pack), "--script", str(HERE / "capture.gd"),
               "--log-file", str(dest / "godot.log"), "--windowed", "--resolution", "640x360",
               "--rendering-driver", "vulkan", "--audio-driver", "Dummy", "--disable-vsync",
               "--fixed-fps", "60", "--quit-after", "8000" if args.sun else "4000", "--", "--deterministic", "--region=saloon,30"]
        with (dest / "run.log").open("w", encoding="utf-8") as log:
            with subprocess.Popen(cmd, cwd=exe.parent, env=env, stdout=subprocess.PIPE,
                                  stderr=subprocess.STDOUT, text=True, errors="replace") as process:
                for line in process.stdout:
                    print(line, end="", flush=True)
                    log.write(line)
        lines = (dest / "run.log").read_text(encoding="utf-8")
        if process.returncode or "OCC COMPLETE" not in lines or "SCRIPT ERROR:" in lines:
            raise SystemExit("Capture failed. Inspect run.log")
        capture, _, shutdown = lines.partition("OCC COMPLETE")
        if args.daylight and any(line.startswith("ERROR:") for line in capture.splitlines()):
            raise SystemExit("Godot reported an error. Inspect run.log before using the results.")
        if args.daylight and ("ERROR:" in shutdown or "WARNING:" in shutdown):
            print("Shutdown diagnostics after the last capture are recorded in run.log")
        if args.gather:
            subprocess.run([sys.executable, str(HERE/"sun"/"restore.py"),str(exe),
                            str(args.gather.resolve()),str(dest)],check=True,env=env)
    if args.daylight:
        reviewer = "surfaces.py" if args.surfaces else "motion.py" if args.motion else "review.py"
        script = HERE / "glass" / "compare.py" if args.barware else HERE / "daylight" / reviewer
        if args.optics:
            script = HERE / "glass" / "optics.py"
        if args.counter or args.irradiance:
            script = HERE / study / "review.py"
        if args.calibrated:
            script = HERE / "calibration" / "review.py"
        if args.temporal:
            subprocess.run([sys.executable, str(HERE/"sun"/"walk.py"),str(dest),
                            str(args.temporal.resolve())],check=True)
            return
        if args.sun:
            script = HERE / "sun" / "review.py"
        subprocess.run([sys.executable, str(script), str(dest)], check=True)
    elif not args.quick:
        subprocess.run([sys.executable, str(HERE / "report.py"), str(dest)], check=True)


if __name__ == "__main__":
    main()
