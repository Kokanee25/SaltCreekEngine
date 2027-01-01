extends Node3D
## Sample a real room once per lighting state. The six render targets are
## discarded after upload. No per-frame readback while the camera moves.
const AXES := [Vector3.RIGHT,Vector3.LEFT,Vector3.UP,Vector3.DOWN,Vector3.BACK,Vector3.FORWARD]
var room := Texture2DArray.new()
var key := Vector3.ZERO
var energy := Vector3.ZERO
var stats := {}
var busy := false
var plates := []
var materials := []
var original := []
var active := {}
var target: Node3D

func _ready() -> void:
	if not has_node("Barware"):
		return
	var pair := get_node("Barware") as Node3D
	var here: String = get_script().resource_path.get_base_dir()
	await get_tree().process_frame
	if await measure(pair):
		bind_pair(pair,here)
		select(true,true,true,true)
	else:
		push_error("Room probe capture failed")

func _shader(folder: String, file: String) -> Shader:
	var path := folder.path_join(file)
	if path.begins_with("res://"):
		return load(path) as Shader
	var result := Shader.new()
	result.code = FileAccess.get_file_as_string(path)
	return result

func bind_pair(pair: Node3D, folder: String) -> void:
	target = pair
	var optics := _shader(folder,"optics.gdshader")
	var receiver := _shader(folder,"contact.gdshader")
	for kind in ["Bottle","Tumbler"]:
		var vessel := pair.get_node(kind) as Node3D
		for mesh in vessel.find_children("*","MeshInstance3D",true,false):
			if mesh.name in [&"Paper",&"Cork"]:
				continue
			var m := ShaderMaterial.new()
			m.shader = optics
			m.set_shader_parameter("bottle",kind=="Bottle")
			var drink := mesh.name in [&"Rye",&"Pour"]
			m.set_shader_parameter("liquid",drink)
			m.render_priority = 12 if drink else 13
			original.append([mesh,mesh.material_override,m])
			materials.append(m)
		var plane := MeshInstance3D.new()
		var patch := PlaneMesh.new()
		patch.size = Vector2(.36,.36) if kind=="Bottle" else Vector2(.22,.22)
		plane.mesh = patch
		plane.position.y = .00065
		plane.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var mat := ShaderMaterial.new()
		mat.shader = receiver
		mat.set_shader_parameter("bottle",kind=="Bottle")
		mat.render_priority = 11
		plane.material_override = mat
		vessel.add_child(plane)
		plates.append(plane)
		materials.append(mat)
	_sync()

func _sync() -> void:
	for m in materials:
		m.set_shader_parameter("source",key)
		m.set_shader_parameter("incident",energy)
	for p in original:
		p[2].set_shader_parameter("room",room)

func select(enabled: bool, reflection: bool, absorption: bool, contacts: bool, projected := true) -> void:
	active = {"enabled":enabled,"reflection":reflection,"absorption":absorption,"contacts":contacts,"projected":contacts and projected}
	for p in original:
		p[0].material_override = p[2] if enabled else p[1]
		p[2].set_shader_parameter("reflections",reflection)
		p[2].set_shader_parameter("absorption",absorption)
	for plane in plates:
		plane.visible = enabled and contacts
		plane.material_override.set_shader_parameter("projected",projected)

func refresh() -> bool:
	if not target or not await measure(target):
		return false
	_sync()
	return true

func measure(pair: Node3D, size := 256, debug_dir := "") -> bool:
	if busy:
		return false
	busy = true
	var start := Time.get_ticks_usec()
	var lens := SubViewport.new()
	lens.size = Vector2i(size,size)
	lens.use_hdr_2d = true
	lens.world_3d = pair.get_world_3d()
	lens.render_target_update_mode = SubViewport.UPDATE_DISABLED
	add_child(lens)
	var eye := Camera3D.new()
	lens.add_child(eye)
	eye.fov = 90.
	eye.near = .012
	eye.far = 150.
	var attrs := CameraAttributesPractical.new()
	attrs.exposure_multiplier = 1.
	eye.attributes = attrs
	var environment := lens.world_3d.environment
	if environment:
		eye.environment = environment.duplicate()
		eye.environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
		eye.environment.tonemap_exposure = 1.
		eye.environment.glow_enabled = false
		eye.environment.adjustment_enabled = false
	eye.global_position = pair.to_global(Vector3(.066,.108,-.062))
	var images: Array[Image] = []
	var moments := Vector3.ZERO
	var flux := Vector3.ZERO
	var brightest := 0.
	var weights := 0.
	var peaks := []
	var saved := pair.visible
	pair.hide()
	for axis in AXES:
		eye.look_at(eye.global_position+axis,Vector3.BACK if absf(axis.y)>.5 else Vector3.UP)
		lens.render_target_update_mode = SubViewport.UPDATE_ONCE
		await RenderingServer.frame_post_draw
		var img := lens.get_texture().get_image()
		if img == null or img.is_empty():
			break
		if not debug_dir.is_empty():
			var preview := img.duplicate()
			preview.convert(Image.FORMAT_RGBA8)
			preview.linear_to_srgb()
			preview.save_png(debug_dir.path_join("face%d.png"%images.size()))
		# Integrate over solid angle on each face. Exclude the counter
		# below us from the incoming upper hemisphere.
		var peak := 0.
		for y in range(1,size,3):
			for x in range(1,size,3):
				var ray := Vector3((x+.5)*2./size-1.,1.-(y+.5)*2./size,-1.)
				var incoming := eye.global_basis * ray.normalized()
				if incoming.y < .0:
					continue
				var color := img.get_pixel(x,y)
				var rgb := Vector3(color.r,color.g,color.b).clampf(0.,32.)
				var luminance := rgb.dot(Vector3(.2126,.7152,.0722))
				peak = maxf(peak,luminance)
				var w := 1./pow(ray.length(),3.)
				weights += w
				moments += incoming*w*luminance
				flux += rgb*w
		peaks.append(peak)
		brightest = maxf(brightest,peak)
		img.generate_mipmaps()
		images.append(img)
	pair.visible = saved
	lens.queue_free()
	busy = false
	if images.size()!=6 or weights<=0. or room.create_from_images(images)!=OK:
		return false
	key = moments.normalized()
	energy = flux/weights
	stats = {"size":size,"peaks":peaks,"key":[key.x,key.y,key.z],"energy":[energy.x,energy.y,energy.z],
		"format":images[0].get_format(),"bytes":6*images[0].get_data_size(),"elapsed_ms":(Time.get_ticks_usec()-start)/1000.}
	print("OCC room ",stats)
	return true
