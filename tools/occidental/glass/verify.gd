extends SceneTree
## Import in a scratch Godot project first. Exercise all three levels from
## actual packed scenes, independently of Western's external GLB loader.
func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var scene := load("res://Barware/Barware.tscn") as PackedScene
	if not scene:
		quit(1)
		return
	var last := 100000
	for level in 3:
		var pair = scene.instantiate()
		pair.level = level
		root.add_child(pair)
		await process_frame
		if pair.triangles<=0 or pair.triangles>=last:
			push_error("Invalid triangle count")
			quit(2)
			return
		last = pair.triangles
		var meshes := pair.find_children("*","MeshInstance3D",true,false) as Array
		if meshes.size()!=6:
			push_error("Missing part")
			quit(3)
			return
		for node in meshes:
			if node.name in [&"Cork",&"Paper"]:
				var m = node.get_active_material(0)
				if not m or not m.albedo_texture:
					push_error("Missing texture")
					quit(4)
					return
			elif not node.material_override is ShaderMaterial:
				push_error("Missing glass material")
				quit(5)
				return
		pair.free()
	print("PASS packed barware")
	quit()
