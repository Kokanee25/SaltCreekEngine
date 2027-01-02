"""Stage private CPU diagnostics from the frozen gate. Never touches the benchmark."""
from pathlib import Path
import argparse
import json
import statistics

HERE = Path(__file__).resolve().parent


def insert(s, before, extra):
    pos = s.index(before)
    return s[:pos]+extra+s[pos:]


def stage(folder):
    """Instrument a copy, leaving the original available as a byte control."""
    gate = (HERE.parent/"gate/gate.gd").read_text(encoding="utf8")
    base = gate[:gate.index("\trl = get_first_node_in_group")]
    base = base.replace("get_script().resource_path.get_base_dir()", 'OS.get_environment("GATE_SOURCE")')
    base = base.replace(" or not RenderingServer.get_rendering_device()", "")
    base = base.replace("await RenderingServer.frame_post_draw", "await process_frame")
    probe = base+(HERE/"cpu.gd.inc").read_text(encoding="utf8")
    field = (HERE.parent/"daylight/field.gd").read_text(encoding="utf8")
    prefix, rest = field.split("func prepare(", 1)
    timed = prefix+'var counts := {"index":0,"stamp":0,"kept":0}\nfunc prepare('
    rest = insert(rest, "\tvar trace := FileAccess", "\tvar start := Time.get_ticks_usec()\n")
    rest = insert(rest, "\tvar buckets := {}", "\tcounts.shader = Time.get_ticks_usec()-start\n")
    rest = insert(rest, "\tvar skipped := 0", "\tcounts.allocate = Time.get_ticks_usec()-then\n")
    rest = insert(rest, "\tfor m in building.get_members():", "\tvar begin := Time.get_ticks_usec()\n")
    rest = insert(rest, "\t\t\t_index_member", "\t\t\tvar clock := Time.get_ticks_usec()\n")
    rest = insert(rest, "\t\tif moving and lo.x",
                  "\t\t\tcounts.index += Time.get_ticks_usec()-clock\n\t\tvar cell_start := Time.get_ticks_usec()\n")
    rest = insert(rest, "\tif gather:\n\t\t_pack_bins(buckets)",
                  "\t\tcounts.stamp += Time.get_ticks_usec()-cell_start\n\t\tcounts.kept += 1\n"
                  "\tcounts.scan = Time.get_ticks_usec()-begin-counts.index-counts.stamp\n"
                  "\tbegin = Time.get_ticks_usec()\n")
    rest = insert(rest, "\tupload = cells.to_byte_array()",
                  "\tcounts.pack = Time.get_ticks_usec()-begin\n\tbegin = Time.get_ticks_usec()\n")
    rest = insert(rest, "\tlocal_from_world = building.global_transform",
                  "\tcounts.copy = Time.get_ticks_usec()-begin\n\tcounts.buckets = buckets.size()\n"
                  "\tcounts.painted = painted\n")
    folder.mkdir(parents=True, exist_ok=False)
    (folder/"probe.gd").write_text(probe, encoding="utf8")
    (folder/"timed.txt").write_text(timed+rest, encoding="utf8")


def summarize(log):
    lines = log.read_text(encoding="utf8", errors="replace").splitlines()
    samples = [json.loads(s[6:]) for s in lines if s.startswith("TIMED ")]
    data = [json.loads(s[5:]) for s in lines if s.startswith("DATA ")]
    if ("GATE COMPLETE" not in lines or len(data)!=3 or
            [(i,j) for i,j,*_ in samples]!=[(i,j) for i in range(3) for j in range(10)] or
            any("ERROR:" in line for line in lines)):
        raise ValueError("Invalid or incomplete audit")
    for row in data:
        print("state, solids, grid bytes, bins bytes, solids bytes, changed cells", row)
    raw = [us/1000 for i,j,us,_ in samples if i and j%2==0]
    profiled = [(us,parts) for i,j,us,parts in samples if i and j%2]
    total = sum(us for us,_ in profiled)
    print("Original post-break ms, mean and median", statistics.mean(raw), statistics.median(raw))
    print("Instrumented mean ms", total/len(profiled)/1000)
    remaining = total
    for name in ("scan","allocate","shader","index","pack","stamp","copy"):
        cost = sum(row[name] for _,row in profiled)
        print(name, "mean %.3f ms, %.2f%%"%(cost/len(profiled)/1000,100*cost/total))
        remaining -= cost
    print("Other mean %.3f ms"%(remaining/len(profiled)/1000))


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=("stage","summarize"))
    parser.add_argument("path",type=Path)
    args = parser.parse_args()
    (stage if args.action=="stage" else summarize)(args.path)
