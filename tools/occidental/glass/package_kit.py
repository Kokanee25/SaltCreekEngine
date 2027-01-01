"""Package only the six original assets and their runtime materials."""
import argparse
import json
from pathlib import Path
import struct
from zipfile import ZipFile, ZIP_DEFLATED


def inspect(path):
    binary = path.read_bytes()
    magic, version, total, count, kind = struct.unpack_from("<4sIII4s",binary)
    if magic != b"glTF" or version != 2 or total != len(binary) or kind != b"JSON":
        raise ValueError(f"Not a complete GLB: {path.name}")
    model = json.loads(binary[20:20+count])
    if any("uri" in item for key in ("buffers","images") for item in model.get(key,[])):
        raise ValueError("Expected a self-contained asset")
    triangles = vertices = 0
    for mesh in model["meshes"]:
        for p in mesh["primitives"]:
            indices = model["accessors"][p["indices"]]["count"]
            if p.get("mode",4)!=4 or indices%3:
                raise ValueError("Expected indexed triangles")
            triangles += indices//3
            vertices += model["accessors"][p["attributes"]["POSITION"]]["count"]
    return dict(vertices=vertices, triangles=triangles, file_bytes=len(binary),
                mesh_bytes=sum(v["byteLength"] for v in model["bufferViews"] if "target" in v))


def package(folder, target):
    here = Path(__file__).parent
    manifest = {}
    for i in range(3):
        for prop in ("Bottle","Tumbler"):
            name=f"{prop}{i}.glb"
            manifest[name]=inspect(folder/name)
    names = ("Barware.tscn","glass.gdshader","barware.gd",
             "Optics.tscn","optics.gd","optics.gdshader","contact.gdshader")
    for name in names:
        if (folder/name).read_bytes() != (here/name).read_bytes():
            raise ValueError(f"Build directory has stale {name}")
    with ZipFile(target, "w", compression=ZIP_DEFLATED) as z:
        for name in [*manifest, *names]:
            z.write(folder/name, "Barware/"+name)
        z.writestr("mesh-data.json",json.dumps(manifest, indent=2))
        z.write(here/"README.md","README.md")
    with ZipFile(target) as z:
        if z.testzip():
            raise ValueError("Damaged kit")
    print("Verified",target,target.stat().st_size,"bytes")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    parser.add_argument("target",type=Path)
    args=parser.parse_args()
    package(args.folder,args.target)
