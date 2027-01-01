"""Record complete inputs to Western's surface operation in a disposable copy."""
from pathlib import Path
import subprocess

MEMBER = "src/structures/structure_member.gd"
SKIN = "src/structures/carved_skin.gd"


def apply_capture(source: Path, scratch: Path, rev: str):
    for name in (MEMBER, SKIN):
        target = scratch / name
        if target.resolve().is_relative_to(source.resolve()) or target.samefile(source / name):
            raise ValueError("Use separate scratch files")
        original = subprocess.check_output(["git", "-C", source, "show", f"{rev}:{name}"], text=True)
        lines = original.splitlines(True)
        if name == MEMBER:
            # Keep the exact setup and every carve, including repeat hits.
            setup = lines[1008].split("voxels.setup(")[1].strip()[:-1]
            carve = "".join(lines[1051:1053]).split("voxels.carve(")[1].strip()[:-1]
            lines[1008] += f'\tvoxels.set_meta(&"lab_history", [[{setup}]])\n'
            lines[1052] += f'\tvoxels.get_meta(&"lab_history").append([{carve}])\n'
        else:
            lines[47] += '''\t\t\tvar lab_path := OS.get_environment("GF_SURFACES")
\t\t\tif Prof.on and lab_path != "":
\t\t\t\tvar history: Array = voxels.get_meta(&"lab_history") if voxels != null else []
\t\t\t\tvar dump := FileAccess.open(lab_path.path_join(str(Time.get_ticks_usec()) + ".cut"), FileAccess.WRITE)
\t\t\t\tdump.store_var([arrays, fmt, xf, boxes, cell, size, masks, history, layer, var_to_bytes(made)])
\t\t\t\tdump.close()
\t\t\t\tprint("CUT_CAPTURE ", history.size(), " ", made.size())
'''
        target.write_text("".join(lines), encoding="utf8")
