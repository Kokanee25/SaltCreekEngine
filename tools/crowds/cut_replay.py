"""Compare Western's complete cut surface against Rust on the same shots."""
import argparse
import json
from pathlib import Path
import shutil
from statistics import median
import subprocess
import tempfile

from fight_probe import REV, SKIN, install_extension

HERE = Path(__file__).resolve().parent


def check_log(log, n):
    """Require one capture per logged cut and successful completion of the fight."""
    before, ack, _ = log.partition('[bridge] {"cmd":"quit","ok":true,')
    if not ack or any(line.startswith(("ERROR:", "SCRIPT ERROR:")) for line in before.splitlines()):
        raise ValueError("Incomplete or failed capture")
    if not n or sum(line.startswith("CUT_CAPTURE ") for line in before.splitlines()) != n:
        raise ValueError("Capture count differs from fight log")


def report(rows, count):
    if not count or len(rows) != count:
        raise ValueError("Missing or extra surfaces")
    for row in rows:
        if any(len(row[key]) != 2 or any(len(arm) != 3 or min(arm) < 0 for arm in row[key])
               for key in ("us", "cpu")):
            raise ValueError("Incomplete comparison")
    print("matched cuts", count, "vertices", sum(r["out"] for r in rows),
          "layers", sum(r["layer"] for r in rows), "repeat hits", sum(r["hits"] > 1 for r in rows))
    for arm, label in enumerate(("Western", "Rust")):
        best = [min(row["us"][arm]) / 1000 for row in rows]
        all_times = [t / 1000 for row in rows for t in row["us"][arm]]
        cpu = [t / 1000 for row in rows for t in row["cpu"][arm]]
        print(label, "median best ms", round(median(best), 5), "total best ms", round(sum(best), 3),
              "peak best ms", max(best), "under 3 ms", sum(t < 3 for t in best))
        print("all calls", len(all_times), "median ms", round(median(all_times), 5),
              "p95 ms", sorted(all_times)[(95 * len(all_times) - 1) // 100], "peak ms", max(all_times),
              "under 3 ms", sum(t < 3 for t in all_times))
        print("thread CPU median ms", round(median(cpu), 5), "peak ms", max(cpu),
              "under 3 ms", sum(t < 3 for t in cpu), "CPU at worst wall ms", cpu[all_times.index(max(all_times))])
    return all(min(row["us"][1]) < 3000 for row in rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("western", type=Path)
    parser.add_argument("captures", type=Path, nargs="+")
    parser.add_argument("--godot", default="godot")
    parser.add_argument("--trials", type=int, default=1, help="Fresh Godot processes per capture set")
    parser.add_argument("--linked", action="store_true",
                        help="Link the verified Western voxel sources instead of dispatching through Godot")
    parser.add_argument("--plugin", type=Path, help="Directory with the pinned Western Linux plugin")
    parser.add_argument("--log", type=Path, action="append",
                        help="Verify against one fight log per folder in the same order")
    args = parser.parse_args()
    if args.trials < 1:
        parser.error("At least one trial required")
    if args.log and len(args.log) != len(args.captures):
        parser.error("Supply one --log per capture directory")
    plugin = args.plugin or args.western / "addons/saltcreek_native/bin"
    source = subprocess.check_output(["git", "-C", args.western, "show", f"{REV}:{SKIN}"],
                                     text=True).splitlines(True)
    # Keep the original function intact, including packing and the _stays voxel checks.
    code = (HERE / "cut_bench.gd.in").read_text() + "\n" + source[16] + "".join(source[88:97] + source[156:445])
    passed = True
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "project.godot").write_text("config_version=5\n")
        (root / "run.gd").write_text(code)
        (root / ".godot").mkdir()
        if args.linked:
            import linked_build
            linked_build.install(root, args.western)
            (root / ".godot/extension_list.cfg").write_text("res://lab.gdextension\n")
        else:
            (root / ".godot/extension_list.cfg").write_text("res://lab.gdextension\nres://western.gdextension\n")
            install_extension(root)
            shutil.copy(plugin / "libsaltcreek_native.so", root)
            (root / "western.gdextension").write_text(
                (root / "lab.gdextension").read_text().replace("libcrowd_lab", "libsaltcreek_native"))
        for trial in range(args.trials):
            print("Trial", trial + 1)
            rows = []
            count = 0
            for index, folder in enumerate(args.captures):
                n = len(list(folder.glob("*.cut")))
                if args.log:
                    check_log(args.log[index].read_text(encoding="utf8"), n)
                run = subprocess.run([args.godot, "--headless", "--path", root, "--script", "run.gd",
                                      "--", folder.resolve()], stdout=subprocess.PIPE,
                                     stderr=subprocess.STDOUT, text=True, timeout=180)
                if not n or run.returncode or "ERROR" in run.stdout or f"PASS cuts {n}" not in run.stdout.splitlines():
                    raise SystemExit("Invalid replay\n" + run.stdout[-1900:])
                for line in run.stdout.splitlines():
                    if line.startswith("CUT "):
                        rows.append(json.loads(line[4:]))
                        print(len(rows), line)
                count += n
            if not report(rows, count):
                passed = False
    if not passed:
        raise SystemExit("At least one Rust cut exceeded the best-of-three budget")


if __name__ == "__main__":
    main()
