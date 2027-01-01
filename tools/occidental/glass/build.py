"""Run with Blender's bpy package. Metres in Blender and in the exported GLBs."""
import argparse
import json
from math import cos, sin, pi, hypot
from pathlib import Path
from shutil import copyfile

import bpy
import bmesh

import paper

# Radius, elevation in mm. Trace the underside, exterior, lip and cavity
# continuously. A solid base separates the indent from the interior floor.
BOTTLE = [(0,7),(12,6.8),(25,4),(33,.45),(36,0),(38,0),(40,.8),(41.4,2.8),
          (42,5),(42,8),(41.6,10),(41.5,14),(41.5,145),(41.7,156),(41.7,161),
          (41.25,165),(40,169),(37,173),(32,177),(25,181),(19,186),(16,191),
          (14.9,197),(13.7,219),(12.9,249),(13,252),(15.5,253),(16,254.5),
          (16,257),(15,258),(14.6,258.5),(14.8,259.5),(16.3,260.5),
          (16.5,270),(15.7,272.2),(14,273),(11.5,272.9),(10.2,271.6),(10,269),
          (9.65,251),(11.9,198),(13,190),(17,184),(24,178),(31,174),(36,169),
          (38,165),(38.6,159),(38.5,16),(38,12),(36,9.5),(31,9.6),(19,12),(0,13)]
TUMBLER = [(0,1.7),(19,1.7),(22,.7),(23,0),(25,0),(26.4,.6),(27.2,1.8),
           (27.5,4),(27.5,6),(27.1,7),(27.15,8),(27.7,12),(29.9,38),
           (30.4,42),(30.7,45),(31,48),(31.9,61),(31.9,62.4),(31.6,63.1),
           (30.9,63.45),(30.1,63.2),(29.7,62.5),(29.6,61),(28.6,48),
           (25.6,12),(25.25,10.4),(24,9.1),(22.6,8.7),(0,8.7)]
CORK = [(0,254),(9,254),(9.7,255),(10.2,272),(11,273),(11.4,279),(10.4,280),(0,280)]
RYE = [(0,13.25),(19,12.25),(31,9.85),(36,9.8),(37.75,12),(38.22,16),
       (38.22,137),(38.2,141.4),(37.75,140.5),(36,140),(0,140)]
POUR = [(0,8.9),(22.6,8.9),(23.8,9.3),(25,10.7),(25.35,12),
        (26.86,30.6),(26.9,32.5),(26.55,31.5),(25.5,31.1),(23,31),(0,31)]


def material(name, color, rough, texture=None, glass=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color,1)
    shader.inputs["Roughness"].default_value = rough
    if glass:
        shader.inputs["IOR"].default_value = 1.51 if name.endswith("Glass") else 1.36
        shader.inputs["Transmission Weight"].default_value = .97
    if texture:
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(str(texture))
        node.image.pack()
        m.node_tree.links.new(node.outputs["Color"],shader.inputs["Base Color"])
    return m


def mesh_object(name, vertices, faces, uv, mat, closed=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if mesh.validate():
        raise ValueError(f"Invalid {name}")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if closed and (not all(e.is_manifold and e.is_contiguous for e in bm.edges)
                   or bm.calc_volume(signed=True) <= 0):
        raise ValueError(f"Open or reversed shell in {name}")
    if min(f.calc_area() for f in bm.faces) < 1e-12:
        raise ValueError(f"Collapsed polygon in {name}")
    bm.free()
    uvs = mesh.uv_layers.new(name="BarUV")
    for poly, coords in zip(mesh.polygons,uv):
        poly.use_smooth = True
        for loop, coord in zip(poly.loop_indices,coords):
            uvs.data[loop].uv = coord
    ob = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(ob)
    mesh.materials.append(mat)
    return ob


def simplify(profile,tol):
    if tol == 0 or len(profile) <= 2:
        return profile
    x,y = profile[0]
    dx,dy = profile[-1][0]-x,profile[-1][1]-y
    def error(p):
        t = max(0,min(1,((p[0]-x)*dx+(p[1]-y)*dy)/max(.0001,dx*dx+dy*dy)))
        return hypot(p[0]-x-t*dx,p[1]-y-t*dy)
    i = max(range(1,len(profile)-1),key=lambda j:error(profile[j]))
    if error(profile[i]) <= tol:
        return [profile[0],profile[-1]]
    return simplify(profile[:i+1],tol)[:-1]+simplify(profile[i:],tol)


def turn(name, profile, sides, mat, tier):
    profile = simplify(profile,(0,.22,.75)[tier])
    verts, rings, faces, uv = [],[],[],[]
    low,high = min(p[1] for p in profile),max(p[1] for p in profile)
    for r,h in profile:
        ring=[]
        for j in range(sides if r else 1):
            a = 2*pi*j/sides
            rad = r
            if name=="BottleGlass" and r:
                rad += .115*sin(3*a+h*.022)+.043*sin(7*a-h*.043)
                if r>39 and 5<h<166 and j in (sides//4,3*sides//4):
                    rad += .19
            if name=="TumblerGlass" and r>26 and 8<=h<=45 and h<r*1.5:
                # Ten panels die into the circular rim, with soft arched ends.
                edge = cos(10*a)
                depth = max(0,min(1,(h-7)/4,(46+2*edge-h)/8))
                rad -= .73*depth*(.5+.5*edge)
            if name=="Cork" and r:
                rad += .09*sin(6*a+h)
            ring.append(len(verts))
            verts.append((rad*cos(a)*.001,rad*sin(a)*.001,h*.001))
        rings.append(ring)
    for i,(a,b) in enumerate(zip(rings,rings[1:])):
        v0,v1 = [(row[1]-low)/(high-low) for row in profile[i:i+2]]
        for j in range(sides):
            k=(j+1)%sides
            left,right=j/sides,(j+1)/sides
            if len(a)==1:
                face=[a[0],b[k],b[j]]
                coords=[((left+right)/2,v0),(right,v1),(left,v1)]
            elif len(b)==1:
                face=[a[j],a[k],b[0]]
                coords=[(left,v0),(right,v0),((left+right)/2,v1)]
            else:
                face=[a[j],a[k],b[k],b[j]]
                coords=[(left,v0),(right,v0),(right,v1),(left,v1)]
            faces.append(face)
            uv.append(coords)
    return mesh_object(name,verts,faces,uv,mat)


def label(mat, tier):
    count=(64,32,12)[tier]
    # A coarse label spans a chord while a bottle vertex can lie directly
    # behind its midpoint. Account for the widest profile, wobble and
    # print ripple to keep paper clear of the simplified wall.
    base=(.04192,.04213,.04258)[tier]
    if tier==2 and (base-.00007)*cos(2.31/(2*count)) <= .04216:
        raise ValueError("The distant label can intersect the outer wall")
    verts,faces,uv=[],[],[]
    for j in range(count+1):
        u=j/count
        a=(u-.5)*2.31
        for v in (0,1):
            radius=base+.00007*sin(a*14+v)
            height=.026+v*.113+.00045*sin(4*a+v)+.0007*a
            verts.append((radius*cos(a),radius*sin(a),height))
    for j in range(count):
        a=2*j
        faces.append((a,a+2,a+3,a+1))
        uv.append([(j/count,0),((j+1)/count,0),((j+1)/count,1),(j/count,1)])
    return mesh_object("Paper",verts,faces,uv,mat,False)

def build(folder):
    folder.mkdir(parents=True,exist_ok=True)
    paper.make(folder)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bottle = material("BottleGlass",(.66,.43,.19),.115,glass=True)
    cup = material("TumblerGlass",(.92,.97,.96),.067,glass=True)
    whiskey = material("Whiskey",(.79,.24,.028),.045,glass=True)
    cork = material("Stopper",(.26,.14,.06),.83,folder/"Cork.png")
    stock = material("Letterpress",(.83,.69,.44),.88,folder/"Hart.png")
    manifest = {}
    for tier in (2,1,0):
        for kind in ("Bottle","Tumbler"):
            bpy.ops.object.select_all(action="DESELECT")
            if kind == "Bottle":
                parts=[turn("BottleGlass",BOTTLE,(128,48,24)[tier],bottle,tier),
                       turn("Cork",CORK,(48,24,12)[tier],cork,tier),
                       turn("Rye",RYE,(80,32,16)[tier],whiskey,tier), label(stock,tier)]
            else:
                parts=[turn("TumblerGlass",TUMBLER,(140,60,30)[tier],cup,tier),
                       turn("Pour",POUR,(100,40,20)[tier],whiskey,tier)]
            for ob in parts:
                ob.select_set(True)
            name=f"{kind}{tier}.glb"
            result=bpy.ops.export_scene.gltf(filepath=str(folder/name),export_format="GLB",
                use_selection=True,export_yup=True,export_cameras=False,export_lights=False,
                export_tangents=False,export_apply=False,export_animations=False)
            assert "FINISHED" in result
            manifest[name]={"bytes":(folder/name).stat().st_size,
                "triangles":sum(len(o.data.loop_triangles) for o in parts),
                "parts":[o.name for o in parts]}
            if tier:
                for ob in parts:
                    mesh=ob.data
                    bpy.data.objects.remove(ob,do_unlink=True)
                    bpy.data.meshes.remove(mesh)
            elif kind=="Bottle":
                for ob in parts:
                    ob.location.y=-.082
            else:
                for ob in parts:
                    ob.location.y=.082
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/"Barware.blend"),compress=True)
    for name in ("Barware.tscn","barware.gd","glass.gdshader",
                 "Optics.tscn","optics.gd","optics.gdshader","contact.gdshader"):
        copyfile(Path(__file__).with_name(name),folder/name)
    (folder/"meshes.json").write_text(json.dumps(manifest,indent=2),encoding="utf8")
    print(manifest)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    build(parser.parse_args().output.resolve())
