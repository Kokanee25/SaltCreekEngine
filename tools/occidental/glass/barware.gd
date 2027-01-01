@tool
extends Node3D
## Drop the scene into a Godot 4 Forward+ project, or use populate() from
## the external capture fixture. Model space uses metres and a Y-up origin.
@export_range(0,2) var level := 0
var triangles := 0

func _ready() -> void:
	var path: String = get_script().resource_path
	if path.begins_with("res://") and not has_node("Bottle"):
		if not populate(path.get_base_dir(),level):
			push_error("Failed to load whiskey pair")

func _asset(path: String) -> Node3D:
	if path.begins_with("res://"):
		var packed := load(path) as PackedScene
		return packed.instantiate() if packed else null
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(path,state)!=OK:
		return null
	return doc.generate_scene(state) as Node3D

func populate(folder: String, tier: int) -> bool:
	if tier<0 or tier>2 or has_node("Bottle"):
		return false
	var path := folder.path_join("glass.gdshader")
	var shader: Shader
	if folder.begins_with("res://"):
		shader = load(path)
	else:
		shader = Shader.new()
		shader.code = FileAccess.get_file_as_string(path)
	var matched := {}
	for kind in ["Bottle","Tumbler"]:
		var model := _asset(folder.path_join(kind+str(tier)+".glb"))
		if not model:
			return false
		model.name = kind
		add_child(model)
		if kind=="Tumbler":
			model.position = Vector3(.132,0,-.124)
		for part in model.find_children("*","MeshInstance3D",true,false):
			var key := String(part.name)
			matched[key] = true
			triangles += int(part.mesh.get_faces().size()/3)
			if key in ["Paper","Cork"]:
				continue
			var surface := ShaderMaterial.new()
			surface.shader = shader
			var liquid := key in ["Pour","Rye"]
			surface.set_shader_parameter("liquid",liquid)
			surface.set_shader_parameter("bottle",kind=="Bottle")
			surface.render_priority = 0 if liquid else 1
			part.material_override = surface
	print("Barware tier ",tier," ",matched.keys()," triangles ",triangles)
	return matched.has_all(["Paper","Cork","BottleGlass","TumblerGlass","Rye","Pour"])
