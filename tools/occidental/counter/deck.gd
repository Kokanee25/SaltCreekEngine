extends Node3D
## Coordinates in metres, relative to the bottom of the bottle.
const LOW := Vector3(-.49,-.065,-1.72)
const HIGH := Vector3(.35,0.,1.42)
const ROUND := .012
var mirror
var mat: ShaderMaterial
var slab: MeshInstance3D
var triangles := 0
var map_bytes := 0

func _grid(axis: int) -> Array:
	var points := []
	for i in 9:
		points.append(LOW[axis]+ROUND*i/8.)
	for i in range(8,-1,-1):
		points.append(HIGH[axis]-ROUND*i/8.)
	return points

func geometry() -> ArrayMesh:
	# Project a subdivided box onto the radius around a smaller box. Shared
	# positions have the same analytic normal on sides, fillets and corners.
	var lo := LOW+Vector3.ONE*ROUND
	var hi := HIGH-Vector3.ONE*ROUND
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var indices := PackedInt32Array()
	for axis in 3:
		var u := (axis+1)%3
		var v := (axis+2)%3
		var us := _grid(u)
		var vs := _grid(v)
		for side in [-1,1]:
			var start := vertices.size()
			for j in vs.size():
				for i in us.size():
					var p := Vector3.ZERO
					p[axis] = HIGH[axis] if side==1 else LOW[axis]
					p[u] = us[i]
					p[v] = vs[j]
					var q := p.clamp(lo,hi)
					var n := (p-q).normalized()
					vertices.append(q+n*ROUND)
					normals.append(n)
					if i>0 and j>0:
						var d := start+j*us.size()+i
						var a := d-us.size()-1
						var b := a+1
						var c := d-1
						indices.append_array(PackedInt32Array([a,c,d,a,d,b] if side==1 else [a,b,d,a,d,c]))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_INDEX] = indices
	triangles = indices.size()/3
	var result := ArrayMesh.new()
	result.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
	return result

func prepare(folder: String, pair: Node3D, cam: Camera3D, probe, extent: Vector2i) -> bool:
	slab = MeshInstance3D.new()
	slab.mesh = geometry()
	add_child(slab)
	mat = ShaderMaterial.new()
	var code := Shader.new()
	code.code = FileAccess.get_file_as_string(folder.path_join("finish.gdshader"))
	mat.shader = code
	var maps := {"grain":"diff","pores":"nor_gl","gloss":"rough","marks":"finish"}
	for channel in maps:
		var suffix: String = maps[channel]
		var name := "finish.png" if channel=="marks" else "wood_table_001_"+suffix+"_1k.jpg"
		var img := Image.new()
		var bytes := FileAccess.get_file_as_bytes(folder.path_join(name))
		var status := img.load_png_from_buffer(bytes) if channel=="marks" else img.load_jpg_from_buffer(bytes)
		if status!=OK:
			return false
		if not img or img.is_empty() or img.generate_mipmaps()!=OK:
			return false
		map_bytes += img.get_data_size()
		mat.set_shader_parameter(channel,ImageTexture.create_from_image(img))
	mat.set_shader_parameter("limits",Vector2(LOW.x,HIGH.x))
	mat.set_shader_parameter("room",probe.room)
	mat.set_shader_parameter("flux",probe.energy)
	var script := GDScript.new()
	script.source_code = FileAccess.get_file_as_string(folder.path_join("mirror.gd"))
	if script.reload()!=OK:
		return false
	mirror = script.new()
	mirror.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(mirror)
	mirror.setup(cam,pair,extent,probe.energy)
	mat.set_shader_parameter("mirror",mirror.target.get_texture())
	slab.material_override = mat
	return mirror.pairs.size()==6

func show_finish(on: bool, wear: bool, polished: bool, reflected: bool) -> void:
	slab.visible = on
	mat.set_shader_parameter("wear",wear)
	mat.set_shader_parameter("polished",polished)
	mat.set_shader_parameter("reflected",reflected)
	mirror.switch(on and reflected)
