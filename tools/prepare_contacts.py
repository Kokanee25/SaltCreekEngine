"""Reduce a private Western world query to static surroundings for the replay."""
from pathlib import Path
import json
import sys

def prepare(members, rows):
    ids = {r['id'] for r in members}
    seen = set()
    result = dict(boxes=[], ground=[])
    ground = {}
    for row in rows:
        assert row["mode"] == 0 and row["mat"] == [1, 0]
        if row["id"] in ids:
            assert row["type"] == 3 and row["id"] not in seen
            seen.add(row["id"])

            continue
        frame = row["pose"]
        if row["type"] == 8:
            x,y,z = frame["p"]
            key = (x,y,z)
            if key in ground:
                assert row["heights"] == ground[key]
                continue
            ground[key] = row["heights"]
            n = row["w"]
            assert row["h"] == n and len(row["heights"]) == n*n
            assert frame["basis"] == [[2,0,0],[0,1,0],[0,0,2]]
            result["ground"].append([frame["p"], n, [row["heights"][i*n+j] for i in reversed(range(n)) for j in range(n)]])
        else:
            kind = row["type"]
            assert kind in (3,4,5)
            if kind == 3:
                size = row["size"]
            else:
                shape = json.loads(row["shape"])
                size = [shape["radius"],shape["height"],0]
            result["boxes"].append([kind,frame["p"],frame["q"],size])
    assert ground
    return result

if __name__ == "__main__":
    src,context,dest = map(Path,sys.argv[1:])
    output = prepare(json.loads(src.read_text()), json.loads(context.read_text()))
    print("surroundings", {k:len(v) for k,v in output.items()})
    dest.write_text(json.dumps(output,separators=(",",":")))
