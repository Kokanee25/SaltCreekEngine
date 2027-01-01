"""Assemble the counter lab kit without Western files or screenshots."""
import argparse
from pathlib import Path
import shutil
from zipfile import ZipFile, ZIP_DEFLATED
from PIL import Image
from wear import field

HERE = Path(__file__).resolve().parent
G = HERE.parent/"glass"
SURFACES = HERE.parents[2]/"assets"/"surfaces"
SCRIPTS = ["Counter.tscn","counter.gd","deck.gd","mirror.gd","finish.gdshader"]
GLASS = ["Barware.tscn","barware.gd","glass.gdshader","optics.gd","optics.gdshader","contact.gdshader"]
SCANS = [f"wood_table_001_{k}_1k.jpg" for k in ["diff","nor_gl","rough"]]
MODELS = ["Bottle0.glb","Tumbler0.glb"]


def build(pair, dest):
    dest.mkdir(exist_ok=True,parents=True)
    kit = dest/"kit"
    kit.mkdir(exist_ok=True)
    for root,names in ((HERE,SCRIPTS),(G,GLASS),(pair,MODELS),(SURFACES,SCANS)):
        for name in names:
            shutil.copyfile(root/name,kit/name)
    Image.fromarray(field()).save(kit/"finish.png")
    output = dest/"Counter.zip"
    with ZipFile(output,"w",compression=ZIP_DEFLATED) as z:
        for name in [*MODELS,*SCRIPTS,*GLASS,*SCANS,"finish.png"]:
            z.write(kit/name,"Counter/"+name)
        z.write(HERE/"README.md","README.md")
        z.write(SURFACES/"README.md","TextureCredits.md")
    with ZipFile(output) as z:
        if z.testzip():
            raise ValueError("Corrupt archive")
    print(output,output.stat().st_size,"bytes")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pair",type=Path)
    parser.add_argument("dest",type=Path)
    args=parser.parse_args()
    build(args.pair,args.dest)
