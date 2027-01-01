extends Node3D
## One independent view of the six pieces. The player camera and its mirror
## share a projection, with the second camera below the polished surface.
var target: SubViewport
var lens: Camera3D
var source: Camera3D
var pairs := []
var height: float
var enabled := false

func setup(camera: Camera3D, pair: Node3D, extent: Vector2i, energy: Vector3) -> void:
	source = camera
	height = pair.global_position.y
	target = SubViewport.new()
	target.size = extent
	target.world_3d = World3D.new()
	target.use_hdr_2d = true
	target.transparent_bg = true
	target.render_target_update_mode = SubViewport.UPDATE_DISABLED
	target.msaa_3d = Viewport.MSAA_2X
	add_child(target)
	lens = Camera3D.new()
	target.add_child(lens)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color.BLACK
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(energy.x,energy.y,energy.z).linear_to_srgb()
	env.ambient_light_energy = 1.7
	lens.environment = env
	for obj in pair.find_children("*","MeshInstance3D",true,false):
		if obj.name not in [&"Paper",&"Cork",&"BottleGlass",&"Rye",&"TumblerGlass",&"Pour"]:
			continue
		var echo := MeshInstance3D.new()
		echo.mesh = obj.mesh
		echo.material_override = obj.get_active_material(0)
		target.add_child(echo)
		pairs.append([obj,echo])
	sync()

func switch(on: bool) -> void:
	enabled = on
	target.render_target_update_mode = SubViewport.UPDATE_ALWAYS if on else SubViewport.UPDATE_DISABLED
	set_process(on)
	if on:
		sync()

func _process(_dt: float) -> void:
	if enabled:
		sync()

func sync() -> void:
	for p in pairs:
		p[1].global_transform = p[0].global_transform
		p[1].visible = p[0].is_visible_in_tree()
	lens.fov = source.fov
	lens.near = source.near
	lens.far = source.far
	lens.keep_aspect = source.keep_aspect
	var pose := source.global_transform
	pose.origin.y = 2.*height-pose.origin.y
	var axes := pose.basis
	# Flipping local Y restores a right-handed basis. Undo in the surface UV.
	pose.basis = Basis(axes.x.bounce(Vector3.UP),-axes.y.bounce(Vector3.UP),axes.z.bounce(Vector3.UP))
	lens.global_transform = pose
