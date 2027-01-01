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
		var test = load("res://Barware/Optics.tscn").instantiate()
		if not test or not test.has_node("Barware"):
			quit(6)
			return
		# No viewport in headless mode. Supply a known six-face texture
		# and exercise the exact same material assignment as a live capture.
		var faces: Array[Image] = []
		for i in 6:
			var img := Image.create(16,16,false,Image.FORMAT_RGBAH)
			img.fill(Color(.6,.4,.2))
			img.generate_mipmaps()
			faces.append(img)
		if test.room.create_from_images(faces)!=OK:
			quit(7)
			return
		test.key = Vector3.UP
		test.energy = Vector3(.6,.4,.2)
		test.bind_pair(pair,"res://Barware")
		test.select(true,true,true,true)
		if test.materials.size()!=6 or test.plates.size()!=2 or test.original.size()!=4:
			quit(8)
			return
		for part in test.original:
			if (part[0].material_override!=part[2] or part[2].get_shader_parameter("room")!=test.room
					or part[2].shader.get_shader_uniform_list().size()<7):
				quit(9)
				return
		test.select(false,false,false,false)
		for part in test.original:
			if part[0].material_override!=part[1]:
				quit(10)
				return
		for mat in test.plates:
			if mat.visible or mat.material_override.shader.get_shader_uniform_list().size()<3:
				quit(11)
				return
		test.free()
		pair.free()
	print("PASS packed barware and room optics")
	quit()
