"""Prepare a disposable instrumented copy of the Western saloon B lab."""
import argparse
from pathlib import Path
import shutil
import subprocess

from ear_capture import REV, release_cycles, warm_recordings

# Inclusive source lines at REV. The probes are nested. Never sum parent and child.
SPANS = {
    "src/player/player.gd": {
        "locomotion": (512, 512), "crouch": (583, 583), "steer": (608, 608),
        "motion": (636, 648), "slide_up": (641, 641), "slide": (644, 644),
        "stoop": (648, 648), "head": (651, 651), "feet": (653, 653),
        "noise": (147, 147), "foot_audio": (150, 163),
    },
    "src/player/player_wounds.gd": {
        "wounds": (1180, 1180), "law": (1509, 1509), "health": (1510, 1515),
    },
    "src/player/player_give_way.gd": {
        "gap": (300, 300), "retry": (271, 271), "touch": (367, 367),
    },
    "src/try/brawl/try_brawl.gd": {"brawl": (197, 197)},
    "src/structures/structure_member.gd": {
        "cut": (1100, 1100), "inner": (1136, 1139), "collision": (1143, 1146),
    },
    "src/ballistics/ballistics.gd": {
        "sync": (162, 162), "impact": (178, 178), "hit_person": (208, 208),
        "deed": (229, 229), "miss": (497, 497),
    },
}
SKIN = "src/structures/carved_skin.gd"
FIGHT = "experiments/gunfight_lab/fight.gd"


def instrument(lines, spans):
    # Insert the innermost pair first when spans share a boundary.
    for name, (start, end) in sorted(spans.items(), key=lambda pair: pair[1][1] - pair[1][0]):
        indent = lines[start - 1][:len(lines[start - 1]) - len(lines[start - 1].lstrip())]
        if not indent or not lines[end - 1].startswith(indent):
            raise ValueError(name)
        lines[start - 1] = f"{indent}var lab_{name} := Prof.start()\n" + lines[start - 1]
        lines[end - 1] += f'{indent}Prof.stop(&"lab_detail_{name}", lab_{name})\n'
    return "".join(lines)


def apply_probes(source, scratch):
    for name in [*SPANS, SKIN, FIGHT]:
        original = (source / name).read_text(encoding="utf8")
        blob = subprocess.check_output(["git", "-C", source, "show", f"{REV}:{name}"])
        if original != blob.decode("utf8").replace("\r\n", "\n"):
            raise ValueError(f"Unverified reference: {name}")
        target = scratch / name
        if target.resolve().is_relative_to(source.resolve()) or target.samefile(source / name):
            raise ValueError("Probes require separate files")
        if name == SKIN:
            lines = original.splitlines(True)
            lines[156] = lines[156].replace("_cut_surface(", "lab_surface(")
            lines[157] = lines[157].replace("layer := false", "layer: bool, use_rust: bool")
            lines[216] += """\tvar lab_dir := OS.get_environment("GF_CAPTURE_SPLITS")
\tvar lab_input := PackedByteArray()
\tvar lab_planes := PackedFloat64Array()
\tif lab_capture and Prof.on and lab_dir != "":
\t\tlab_input = var_to_bytes([idx, work.pm, work.rows, stride])
\tvar lab_timer := Prof.start()
"""
            original_call = lines[232].strip()
            lines[232] = f"""\t\t\tif use_rust or not lab_input.is_empty():
\t\t\t\tlab_planes.append_array([a, at])
\t\t\tif not use_rust:
\t\t\t\t{original_call}
\tif use_rust:
\t\tvar batch: Array = lab_native.split(idx, work.pm, work.rows, stride, lab_planes)
\t\tidx = batch[0]
\t\twork.pm = batch[1]
\t\twork.rows = batch[2]
\tProf.stop(&"lab_detail_split", lab_timer)
\tif not lab_input.is_empty():
\t\tvar lab_file := FileAccess.open(lab_dir.path_join(str(Time.get_ticks_usec()) + ".bin"), FileAccess.WRITE)
\t\tlab_file.store_var([lab_input, lab_planes, var_to_bytes([idx, work.pm, work.rows])])
\t\tlab_file.close()
"""
            result = "".join(lines) + Path(__file__).with_name("surface_probe.gd.in").read_text(encoding="utf8")
        elif name == FIGHT:
            lines = original.splitlines(True)
            lines[1405] += """\tvar lab_cases := OS.get_environment("GF_GAP_CASES")
\tif lab_cases == "" and FileAccess.file_exists("res://lab_cases.json"):
\t\tlab_cases = "res://lab_cases.json"
\tif lab_cases != "":
\t\tplayer.give_way.lab_cases(lab_cases)
"""
            lines[554] += '''\tif maxf(float(d.get(&"player", 0)), maxf(float(d.get(&"voxels", 0)), float(d.get(&"ballistics", 0)))) >= 2.0:
\t\tvar lab_sample := {"t": t, "wall": _frame_us[-1] / 1000.0}
\t\tfor key: StringName in d:
\t\t\tif String(key).begins_with("lab_detail_") or key in [&"player", &"voxels", &"ballistics"]:
\t\t\t\tlab_sample[key] = d[key]
\t\tprint("FIGHT_PROFILE ", JSON.stringify(lab_sample))
'''
            result = "".join(lines)
        else:
            result = instrument(original.splitlines(True), SPANS[name])
        if name.endswith("/player_give_way.gd"):
            # Split the conditional so the timer stops even on a clear path.
            condition = original.splitlines()[370].strip()
            if not condition.startswith("if not PhysicsServer3D.body_test_motion("):
                raise ValueError("Motion call moved")
            result = result.replace(condition, (
                "var lab_before := Prof.start()\n"
                f"\t\tvar lab_clear := {condition[3:-1]}\n"
                '\t\tProf.stop(&"lab_detail_sweeps", lab_before)\n'
                "\t\tif lab_clear:"
            ))
            start = original.splitlines()[319]
            assert "player.global_transform" in start
            result = result.replace(start + "\n\tfor i in roundi(", start +
                "\n\tif lab_from != Vector3.INF: xf.origin = lab_from\n\tvar lab_origin := xf.origin\n\tfor i in roundi(")
            result = result.replace("(player.global_position - xf.origin).dot(way)", "(lab_origin - xf.origin).dot(way)")
            result = result.replace("func _gap_spot(", "func lab_search(")
            result = result.replace("= _touching(xf, past_men)", "= lab_exclusions(xf, past_men)")
            result += Path(__file__).with_name("gap_probe.gd.in").read_text(encoding="utf8")
        target.write_text(result, encoding="utf8")


def install_extension(root):
    lab = Path(__file__).resolve().parent
    subprocess.run(["cargo", "build", "--release", "--locked", "--target-dir", lab / "target"],
                   cwd=lab, check=True)
    shutil.copy(lab / "target/release/libcrowd_lab.so", root)
    (root / "lab.gdextension").write_text(
        '[configuration]\nentry_symbol="gdext_rust_init"\ncompatibility_minimum="4.7"\n'
        '[libraries]\nlinux.x86_64="res://libcrowd_lab.so"\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("western", type=Path)
    parser.add_argument("scratch", type=Path)
    parser.add_argument("--raw-texture", action="store_true", help="Skip GPU texture compression in the headless copy")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--capture-hearing", action="store_true", help="Log hearing and reaction events for replay")
    mode.add_argument("--capture-surfaces", action="store_true",
                      help="Only capture complete Western cuts to GF_SURFACES for offline comparison")
    mode.add_argument("--paired-surfaces", action="store_true",
                        help="Build and include the experimental Rust surface splitter")
    args = parser.parse_args()
    ref = args.western.resolve()
    if subprocess.check_output(["git", "-C", ref, "rev-parse", "HEAD"], text=True).strip() != REV:
        raise ValueError(f"Use Western {REV}")
    if args.scratch.resolve().is_relative_to(ref):
        raise ValueError("Use a new directory outside Western")
    resources = ("docs/story/people.json", "experiments/building_lab/play.gd")
    for required in (*resources, "assets/weapons/colt_saa_rig.json", "assets/weapons/winchester73_rig.json",
                     "addons/saltcreek_native/bin/libsaltcreek_native.so"):
        if not (ref / required).is_file():
            raise ValueError(f"Missing {required}. Use an imported Linux build with complete assets.")
    args.scratch.mkdir(parents=True)
    for name in resources:
        (args.scratch / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ref / name, args.scratch / name)
    for name in ("src", "assets", "scenes", "config", "addons", "experiments/gunfight_lab"):
        shutil.copytree(ref / name, args.scratch / name,
                        ignore=shutil.ignore_patterns("target", "__pycache__"))
    if args.raw_texture:
        for asset in (args.scratch / "assets").rglob("*.import"):
            content = asset.read_text(encoding="utf8")
            if 'importer="texture"' in content and 'compress/mode=2' in content:
                asset.write_text(content.replace("compress/mode=2", "compress/mode=3"), encoding="utf8")
    for name in ("project.godot", "icon.svg", "icon.svg.import"):
        shutil.copy(ref / name, args.scratch)
    release_cycles(ref, args.scratch)
    warm_recordings(ref, args.scratch)
    if args.capture_hearing:
        from ear_capture import capture
        capture(ref, args.scratch)
        return
    if args.capture_surfaces:
        from capture_surfaces import apply_capture
        apply_capture(ref, args.scratch, REV)
        return
    apply_probes(ref, args.scratch)
    if args.paired_surfaces:
        install_extension(args.scratch)


if __name__ == "__main__":
    main()
