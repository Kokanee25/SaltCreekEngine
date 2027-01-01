"""Check a private saloon B trace and time both arms in a temporary Godot project."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

from ear_capture import original, REACTION, SENSES
from fight_probe import REV, install_extension

HERE = Path(__file__).resolve().parent


def listener(source):
    def extract(path):
        lines = original(source, path).splitlines(True)
        return lambda a, b: "".join(lines[a-1:b]) + "\n"

    s, r = extract(SENSES), extract(REACTION)
    outlaw = extract("src/bodies/outlaw_brain.gd")
    civilian = extract("src/people/civilian_brain.gd")
    # Supply the recorded ray instead of calling physics. Leave both decisions
    # and the point at which the control consumes random numbers intact.
    control = s(38, 38) + s(727, 727) + s(163, 168) + s(188, 193)
    control += s(732, 742).replace("body.is_inside_tree()", "body.inside")
    control += "\trays += 1\n\tvar hit := observation\n" + s(748, 768)
    control += "func commit(at: Vector3, kind: StringName, source: Node, from: Vector3, err: float):\n"
    control += s(754, 754) + s(756, 768)
    reaction = (r(27, 49) + r(65, 65) + r(93, 109) + r(118, 122) + r(133, 133)
                + r(181, 221) + r(225, 227) + r(231, 251) + r(372, 374)
                + r(288, 306) + "\treturn true\n")
    reaction = (reaction.replace("_rng", "_start_rng").replace("GameAudio.SPEED_OF_SOUND", "343.0")
                .replace("Engine.get_physics_frames()", "tick"))
    dispatch = (civilian(601, 611).replace("_on_heard", "civilian_heard")
                .replace("reaction.sense", "respond").replace("fear +=", "brain_fear +="))
    bandit = (outlaw(546, 557) + outlaw(562, 567) + outlaw(574, 594) + outlaw(3880, 3891))
    bandit = bandit.replace("senses.", "").replace("fear +=", "brain_fear +=")
    return (HERE / "listener.gd.in").read_text() + "\n" + control + reaction + dispatch + bandit


def extract_tape(log, out):
    acknowledged = False
    count = 0
    for line in log:
        if line.startswith('EAR_TRACE '):
            count += 1
            out.write(line.removeprefix('EAR_TRACE '))
        elif line.startswith('[bridge] {"cmd":"quit","ok":true,'):
            acknowledged = True
        elif line.startswith(("ERROR:", "SCRIPT ERROR:", "Leaked instance:")) or any(
                term in line for term in ("leaked at exit", "still in use at exit", "ending the process")):
            raise ValueError(line[:180])
    if not count or not acknowledged:
        raise ValueError("Missing hearing trace or successful bridge quit")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("western", type=Path)
    parser.add_argument("log", type=Path)
    parser.add_argument("--godot", default="godot")
    args = parser.parse_args()
    if not subprocess.check_output([args.godot, "--version"], text=True).startswith("4.7.2."):
        raise ValueError("Use Godot 4.7.2")
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        with args.log.open() as log, (root / "trace").open("w") as out:
            extract_tape(log, out)
        install_extension(root)
        (root / "project.godot").write_text("config_version=5\n")
        (root / ".godot").mkdir()
        (root / ".godot/extension_list.cfg").write_text("res://lab.gdextension\n")
        (root / "listener.gd").write_text(listener(args.western))
        shutil.copy(HERE / "ears.gd", root)
        print(f"Control Western {REV}")
        run = subprocess.run([args.godot, "--headless", "--verbose", "--path", root,
                              "--script", "ears.gd"], capture_output=True, text=True, timeout=120)
        for line in run.stdout.splitlines():
            if line.startswith("EAR "):
                print(line)
        output = run.stdout + run.stderr
        if run.returncode or "EAR PASS" not in run.stdout or any(
                msg in output for msg in ("ERROR:", "Leaked instance", "leaked at exit", "still in use at exit")):
            raise SystemExit(run.stderr[:1800] or output[-1200:])


if __name__ == "__main__":
    main()
