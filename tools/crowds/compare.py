"""Build a disposable Godot control from two verified, local Western files."""
import argparse
import hashlib
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
REV = "702f43121743cfdade7d721af5e282e5e99cd4e1"
SENSES = "src/people/senses.gd"
LOOK = "addons/saltcreek_native/src/look.rs"
DIGEST = {
    SENSES: "cf90e9790a1aee5a893fb479cb2b58aa8d76a69293ce90351010958ed944fed2",
    LOOK: "1f7e333ecf99dfc8070c19461eb7f99f2a4fc742cc3bf89c33dd7f1292e2c79a",
}


def verified(root, path):
    source = (root / path).read_text(encoding="utf8").rstrip() + "\n"
    if hashlib.sha256(source.encode()).hexdigest() != DIGEST[path]:
        raise ValueError(f"{path} differs from Western {REV}")
    return source


def observer(source):
    def method(name):
        start = source.index(f"\nfunc {name}(") + 1
        end = source.index("\n\n", start)
        return source[start:end] + "\n"

    original = method("_look_native")
    # Keep the original control intact. In the experimental arm the same
    # LookCore still receives candidates, requests lines and finishes the look.
    batch = original.replace("func _look_native(", "func _batch(")
    batch = batch[:batch.index("\tvar entries:")] + (
        "\tfor c: int in keep:\n\t\trows.append(people[cand[c]])\n"
    ) + batch[batch.index("\tvar pts:"):]
    batch = batch[:batch.index("\t_take_in(")] + (
        "\tapply_events(native.observe(dt, _dt_sum, _clock, calm_every, "
        "PeopleGrid.ids, PeopleGrid.positions, cand, keep, vis))\n"
    )
    constants = [re.search(rf"^const {key} := .+$", source, re.M)[0]
                 for key in ("NOTICE_RATE", "PERIPHERAL")]
    return "\n".join([(HERE / "observer.gd.in").read_text(), *constants,
                      method("_entry"), method("_take_in"), original, batch])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("western", type=Path)
    parser.add_argument("--godot", default="godot")
    args = parser.parse_args()
    source = verified(args.western, SENSES)
    look = verified(args.western, LOOK)
    version = subprocess.check_output([args.godot, "--version"], text=True).strip()
    if not version.startswith("4.7.2."):
        raise ValueError(f"Expected Godot 4.7.2, found {version}")
    print(f"Western {REV} / Godot {version} / {platform.platform()}", flush=True)
    os_name, library = {
        "Linux": ("linux", "libcrowd_lab.so"),
        "Windows": ("windows", "crowd_lab.dll"),
    }[platform.system()]
    target = HERE / "target"
    with tempfile.TemporaryDirectory() as directory:
        project = Path(directory)
        for name in ["Cargo.toml", "Cargo.lock", "bench.gd"]:
            shutil.copy(HERE / name, project)
        shutil.copytree(HERE / "src", project / "src")
        (project / "src/reference.rs").write_text(look, encoding="utf8")
        with (project / "src/lib.rs").open("a") as lib:
            lib.write("\nmod reference;\n")
        subprocess.run(["cargo", "build", "--locked", "--release", "--target-dir",
                        target], cwd=project, check=True)
        shutil.copy(target / "release" / library, project)
        (project / "observer.gd").write_text(observer(source), encoding="utf8")
        (project / "project.godot").write_text('config_version=5\n')
        (project / ".godot").mkdir()
        (project / ".godot/extension_list.cfg").write_text("res://lab.gdextension\n")
        (project / "lab.gdextension").write_text(
            '[configuration]\nentry_symbol="gdext_rust_init"\ncompatibility_minimum="4.7"\n'
            f'[libraries]\n{os_name}.x86_64="res://{library}"\n')
        result = subprocess.run([args.godot, "--headless", "--path", project,
                                 "--script", "bench.gd"], stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True, timeout=180)
        print(result.stdout)
        result.check_returncode()
        if "ERROR" in result.stdout or "PASS parity" not in result.stdout:
            raise RuntimeError("Incomplete or invalid comparison")


if __name__ == "__main__":
    main()
