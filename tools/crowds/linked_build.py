"""Build a private replay extension against the pinned Western voxel backend."""
from pathlib import Path
import shutil
import subprocess

from fight_probe import REV

HERE = Path(__file__).resolve().parent


def install(root: Path, western: Path):
    # Only the temporary replay project ever contains reference modules.
    project = root / "native"
    src = project / "src"
    shutil.copytree(HERE / "src", src)
    for file in ("Cargo.toml", "Cargo.lock"):
        shutil.copy(HERE / file, project)
    for name in ("carve", "mesh", "sync", "volume", "pool", "member"):
        ref = f"{REV}:addons/saltcreek_native/src/{name}.rs"
        source = subprocess.check_output(["git", "-C", western, "show", ref], text=True)
        if name == "member":
            source += "\n" + (HERE / "linked.rs.in").read_text()
        else:
            with (src / "lib.rs").open("a") as out:
                out.write(f"\n#[allow(dead_code)] mod {name};\n")
        (src / f"{name}.rs").write_text(source)
    target = HERE / "target"
    subprocess.run(["cargo", "build", "--release", "--features", "glam", "--locked",
                    "--target-dir", target], cwd=project, check=True)
    shutil.copy(target / "release/libcrowd_lab.so", root)
    (root / "lab.gdextension").write_text(
        '[configuration]\nentry_symbol="gdext_rust_init"\ncompatibility_minimum="4.7"\n'
        '[libraries]\nlinux.x86_64="res://libcrowd_lab.so"\n')
