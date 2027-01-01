extends SceneTree
## In-process fixture for the public Western export, based on Western's lighting bake-off.
## Run through tools/occidental/run.py with a clean user profile.

const CASES := [
	["noon", 12.0], ["gold", 17.75], ["cloud", 12.0], ["lamps", 21.5], ["breach", 17.0]
]
const BAR := [Vector3(9.9, 2.52, 3.0), Vector3(2.55, 2.4, 9.6), 63.0]
const SIDE := [Vector3(7.85, 2.55, 8.65), Vector3(11.40, 2.05, 5.70), 73.0]
const COUNTER := [Vector3(4.6, 2.55, 4.2), Vector3(1.0, 1.9, 9.0), 66.0]
var added: Array[SpotLight3D] = []
var out: String
var quick := false
var software := false
var vp: SubViewport
var b: Node3D
var clock: Node
var env: Environment
var cam: Camera3D
var rl: Node
var valley: Node3D
var shots: Array = []
var broken := 0
var undo: Array = []
var report := {}
var room_api
var shafts_api

func _initialize() -> void:
	out = OS.get_environment("OCC_OUTPUT")
	quick = OS.get_environment("OCC_QUICK") == "1"
	software = OS.get_environment("OCC_SOFTWARE") == "1"
	if out.is_empty() or not ClassDB.class_exists("FireCore") or DisplayServer.get_name() == "headless":
		push_error("Output directory, native plugin and Forward+ display required")
		quit(2)
		return
	_run.call_deferred()

func _run() -> void:
	print("OCC loading")
	room_api = load("res://src/render/room_light.gd")
	shafts_api = load("res://src/render/sun_shafts.gd")
	seed(1882)
	var settings = root.get_node("Settings")
	settings.autosave = false
	settings.set_world(&"valley")
	load("res://src/world/valley_region.gd").set_from("saloon,30")
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	vp = main.get_node("GameViewport")
	vp.size = Vector2i(768,432) if quick else Vector2i(1280,720)
	vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
	valley = main.find_child("Valley", true, false)
	var player = valley.get_node_or_null("Player")
	if player:
		player.input_enabled = false
		for weapon in player.get("weapons"):
			weapon.visible = false
		player.global_position = Vector3(0,-50,0)
	b = valley.get("buildings").get("saloon")
	clock = valley.find_child("DayCycle", true, false)
	clock.set_physics_process(false)
	clock.day = 1
	clock.set_time(12.0)
	cam = Camera3D.new()
	cam.far = 900
	valley.add_child(cam)
	cam.current = true
	_frame(BAR)
	for n in main.find_children("*","CanvasLayer",true,false):
		n.visible = false
	for n in valley.find_children("*","Label3D",true,false):
		n.visible = false
	await _ticks(100)
	rl = get_first_node_in_group("room_light")
	env = valley.find_child("WorldEnvironment", true, false).environment
	RenderingServer.viewport_set_measure_render_time(vp.get_viewport_rid(),true)
	for person in get_nodes_in_group("people"):
		person.process_mode = Node.PROCESS_MODE_DISABLED
	report = {"device": RenderingServer.get_video_adapter_name(), "engine": Engine.get_version_info().string,
		"size":[vp.size.x,vp.size.y], "members": b.get_members().size(), "software":software, "shots":shots}
	print("OCC ready ",report)
	if not OS.get_environment("OCC_DAYLIGHT").is_empty():
		await _daylight()
		return
	for scene in CASES:
		var key: String = scene[0]
		var h: float = scene[1]
		_frame({"gold":SIDE, "lamps":COUNTER, "breach":SIDE}.get(key, BAR))
		vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
		clock.set_time(h)
		rl.redo()
		var ss = shafts_api.find(self)
		if ss:
			ss.redo()
		await _ticks(120)
		await room_api.settle(self)
		if key == "breach":
			if not _break_wall():
				quit(3)
				return
			await _ticks(180)
			if ss:
				ss.redo()
			await _ticks(75)
			await room_api.settle(self)
		# The first view needs the complete warm-up to initialize reflections.
		# Later views keep the unpaused steps but can skip costly CPU draws.
		var skip_draws := software and key != "noon"
		if skip_draws:
			await _ticks(22)
		vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		await _draw(2 if skip_draws else (10 if quick else 24))
		paused = true
		var settle_frames := 5 if software else (6 if quick else 12)
		if key == "cloud":
			_cloud()
		if key in ["gold","breach"]:
			# A collapse can put bystanders directly in front of the lens.
			# Hide only their visuals after physics settles, across the whole triplet.
			var actors := get_nodes_in_group("people")
			var folk: Node = valley.get("folk")
			if folk != null:
				actors.append(folk)
			for person in actors:
				if person is Node3D:
					_edit(person,"visible",false)
				else:
					for mesh in person.find_children("*","VisualInstance3D",true,false):
						_edit(mesh,"visible",false)
			print("OCC side view actor roots ",actors.size())
		await _draw(settle_frames)
		await _capture(key,"A",h)
		var marker := undo.size()
		_treatment(key)
		await _draw(settle_frames)
		await _capture(key,"B",h)
		for lamp in added:
			lamp.free()
		added.clear()
		_restore(marker)
		if not quick:
			await _draw(settle_frames)
			await _capture(key,"reset",h)
		_restore(0)
		paused = false
		FileAccess.open(out.path_join("metrics.json"), FileAccess.WRITE).store_string(JSON.stringify(report, "  "))
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(self)

func _ticks(n: int) -> void:
	for i in n:
		await physics_frame

func _draw(n: int) -> void:
	for i in n:
		await process_frame

func _frame(view: Array) -> void:
	cam.global_position = b.to_global(view[0])
	cam.look_at(b.to_global(view[1]),Vector3.UP)
	cam.fov = view[2]

func _break_wall(single := false) -> bool:
	var selected := []
	var pushes: Array[Vector3] = []
	for m in b.get_members():
		if m.broken or m.kind in [&"sill",&"plate"]:
			continue
		if single and (m.kind!=&"board" or m.transform.origin.distance_to(Vector3(12.81,2.34,6.17))>.08):
			continue
		var found: Dictionary = room_api.wall_patch(b, m.transform * AABB(-m.size*0.5,m.size))
		if found.get("wall",&"") == &"right" and (found.rect as Rect2).intersects(Rect2(5.2,0.9,1.9,2.4)):
			selected.append(m)
			pushes.append(b.global_basis * Vector3(3.0,0.4,0))
	if selected.is_empty() or (single and selected.size()!=1):
		push_error("No Occidental wall found")
		return false
	var typed := Array([],TYPE_OBJECT,StringName(selected[0].get_class()),selected[0].get_script())
	typed.assign(selected)
	broken += selected.size()
	b.break_members(typed,pushes)
	print("OCC breach ",broken)
	return true

func _edit(obj: Object, prop: String, value: Variant) -> void:
	undo.append([obj,prop,obj.get(prop)])
	obj.set(prop,value)

func _restore(mark: int) -> void:
	while undo.size() > mark:
		var row: Array = undo.pop_back()
		row[0].set(row[1],row[2])

# A lighting proxy for cloud cover. Both A and B receive the same sky treatment.
func _cloud() -> void:
	_edit(clock.sun, "light_energy", 0.0)
	for n in valley.find_children("*","Light3D",true,false):
		if n.name.begins_with("SunPatch"):
			_edit(n, "light_energy", 0.0)
		elif n.name.begins_with("Opening"):
			_edit(n,"light_color",Color(0.76,0.86,1.0))
	for n in valley.find_children("SunShafts","MeshInstance3D",true,false):
		_edit(n,"visible",false)

func _treatment(key: String) -> void:
	var night := key == "lamps"
	_edit(env,"ssao_enabled",true)
	_edit(env,"ssao_radius",0.48)
	_edit(env,"ssao_intensity",3.3)
	_edit(env,"ssao_light_affect",0.82)
	_edit(env,"ssao_ao_channel_affect",0.65)
	_edit(env,"ssil_enabled",true)
	_edit(env,"ssil_radius",2.7)
	_edit(env,"ssil_intensity",1.4)
	for z in rl._rooms[b].zones:
		if is_instance_valid(z.probe):
			_edit(z.probe,"ambient_color_energy",z.probe.ambient_color_energy * (0.72 if night else 0.61))
	for n in valley.find_children("*","Light3D",true,false):
		if not n.is_visible_in_tree() or n.global_position.distance_to(cam.global_position) > 19.0:
			continue
		var label := String(n.name)
		if label.begins_with("Opening"):
			_edit(n,"light_energy",n.light_energy*1.26)
		elif label.begins_with("SunPatch"):
			_edit(n,"light_energy",n.light_energy*1.35)
		elif label.begins_with("DayBounce"):
			_edit(n,"light_energy",n.light_energy*0.76)
		elif label.begins_with("Bounce"):
			_edit(n,"light_energy",n.light_energy*0.75)
		elif night and n is OmniLight3D and b.is_ancestor_of(n):
			_edit(n,"light_energy",n.light_energy*1.14)
	if night:
		# Two local reflections beneath the bar lamps, keeping the far corners dark.
		for z in [5.25,9.65]:
			_pool(Vector3(2.5,2.7,z), Vector3(1.2,2.0,z+0.4), Color(1.0,0.66,0.31),1.8,4.2,56)
	else:
		var late := key == "gold" or key == "breach"
		var cool := key == "cloud"
		var tint := Color(1.0,0.70,0.40) if late else Color(0.75,0.86,1.0)
		# The three actual west windows in saloon_b.json. Emit from the room side
		# of the glass. The edges and occlusion come from real shadow maps.
		for z in [4.3,7.9,11.0]:
			_pool(Vector3(12.51,3.39,z),Vector3(7.3,1.25,z+0.8),tint,16.0 if late else (5.4 if cool else 8.0),10.5,39 if late else 58)
		if not late:
			_pool(Vector3(5.95,3.45,0.28), Vector3(4.5,1.0,5.5),tint,6.0 if cool else 11.0,9.0,54)
		if key == "breach":
			_pool(Vector3(12.54,3.0,6.1), Vector3(6.2,1.15,6.9),tint,23.0,11.0,32)

func _pool(origin: Vector3, target: Vector3, tint: Color, power: float, reach: float, angle: float) -> void:
	var spot := SpotLight3D.new()
	spot.light_color = tint
	spot.light_energy = power
	spot.spot_range = reach
	spot.spot_attenuation = 1.55
	spot.spot_angle = angle
	spot.spot_angle_attenuation = 1.75
	spot.shadow_enabled = true
	spot.shadow_blur = 2.0
	spot.light_size = 0.34
	spot.light_volumetric_fog_energy = 0.35
	valley.add_child(spot)
	spot.global_position = b.to_global(origin)
	spot.look_at(b.to_global(target))
	added.append(spot)

func _capture(key: String, mode: String, h: float) -> void:
	var samples := []
	var gpu := []
	var rid := vp.get_viewport_rid()
	var before := Time.get_ticks_usec()
	for i in (2 if quick or software else 10):
		await process_frame
		var now := Time.get_ticks_usec()
		samples.append((now-before)/1000.0)
		before = now
		gpu.append(RenderingServer.viewport_get_measured_render_time_gpu(rid))
	var row := {"case":key,"mode":mode,"hour":h,"broken":broken,"view":str(cam.global_transform),"pools":added.size(),
		"fov":cam.fov,"edits":undo.size(),"frame_ms":samples,"gpu_ms":gpu,
		"draws":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		"video_bytes":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_VIDEO_MEM_USED),
		"static_bytes":OS.get_static_memory_usage()}
	var img := vp.get_texture().get_image()
	var name := key + "-" + mode
	if img.save_png(out.path_join(name+".png")) != OK:
		quit(4)
	if report.has("method") and img.save_jpg(out.path_join(name+".jpg"),0.91) != OK:
		quit(4)
	shots.append(row)
	print("OCC shot ",name," ",row.draws," draws ",samples)

# Separate from the original spotlight study. No lamp placement or material edits.
func _daylight() -> void:
	var path := OS.get_environment("OCC_DAYLIGHT")
	var program := GDScript.new()
	program.source_code = FileAccess.get_file_as_string(path.path_join("field.gd"))
	if program.reload()!=OK:
		quit(5)
		return
	report["build"] = 9079
	report["window"] = [640,360]
	report["method"] = "daylight-v1"
	report["quick"] = quick
	clock.set_time(12.0)
	rl.redo()
	var ss = shafts_api.find(self)
	if ss:
		ss.redo()
	await _ticks(120)
	await room_api.settle(self)
	var attrs: CameraAttributes = valley.find_child("WorldEnvironment",true,false).camera_attributes
	if attrs:
		attrs.auto_exposure_enabled = false
	report["exposure"] = [env.tonemap_exposure,attrs.exposure_multiplier if attrs else 1.0]
	if not OS.get_environment("OCC_SUN").is_empty():
		var sun_study := GDScript.new()
		sun_study.source_code = FileAccess.get_file_as_string(path.get_base_dir().path_join("sun/study.gd"))
		if sun_study.reload()!=OK:
			quit(16)
			return
		var fixture = sun_study.new()
		if OS.get_environment("OCC_TEMPORAL")=="1":
			var walking := GDScript.new()
			walking.source_code = FileAccess.get_file_as_string(path.get_base_dir().path_join("sun/walk.gd"))
			if walking.reload()!=OK:
				quit(27)
				return
			await walking.new().run(self,program,path,attrs,fixture)
			return
		await fixture.run(self,program,path,attrs)
		return
	if not OS.get_environment("OCC_BARWARE").is_empty():
		await _barware(program,path,attrs)
		return
	if OS.get_environment("OCC_SURFACES")=="1":
		await _surfaces(program,path,attrs)
		return
	if OS.get_environment("OCC_MOTION")=="1":
		await _motion(program,path)
		return
	for key in (["bar"] if quick else ["bar","wall","breach"]):
		_frame(BAR if key=="bar" else SIDE)
		if key == "breach":
			vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
			# The snap also triggers Western's hearing and audio space queries.
			# Enter a physics tick before asking the building to release timber.
			await physics_frame
			if not _break_wall():
				quit(3)
				return
			await _ticks(180)
			if ss:
				ss.redo()
			await _ticks(75)
			await room_api.settle(self)
		vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		await _draw(6 if quick else 18)
		paused = true
		var settle := 4 if quick else 9
		var mark := undo.size()
		for actor in get_nodes_in_group("people"):
			if actor is Node3D:
				_edit(actor,"visible",false)
		await _draw(settle+6)
		await _capture(key,"A",12.0)
		for mode in (["B"] if quick else ["B","dense"]):
			var effect = program.new()
			effect.passes = 1 if mode=="B" else 8
			var info: Dictionary = effect.prepare(path,b,cam,vp.size)
			var compositor := Compositor.new()
			compositor.compositor_effects = [effect]
			print("OCC daylight ",key," ",mode," ",info)
			var start := Time.get_ticks_usec()
			cam.compositor = compositor
			await _draw(effect.passes+settle)
			info["warmup_ms"] = (Time.get_ticks_usec()-start)*0.001
			if effect.error!="" or effect.frames<1:
				push_error("Daylight pass did not execute: "+effect.error)
				quit(6)
				return
			await _capture(key,mode,12.0)
			RenderingServer.call_on_render_thread(effect.read_field)
			await _draw(2)
			info.merge(effect.reading)
			info["samples"] = effect.passes*64
			shots.back()["field"] = info
			print("OCC field ",info)
			cam.compositor = null
			await _draw(2)
			RenderingServer.call_on_render_thread(effect.release)
		await _draw(settle)
		await _capture(key,"reset",12.0)
		_restore(mark)
		paused = false
		FileAccess.open(out.path_join("metrics.json"), FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(self)

# Lab 02. Keep one light field attached through the entire camera path.
func _motion(program: GDScript, path: String) -> void:
	report.method = "daylight-v2"
	report["path"] = []
	report["changes"] = []
	var entry := [Vector3(11.46,2.52,1.38),BAR[1],72.0]
	_frame(entry)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	await _draw(8 if quick else 18)
	paused = true
	for actor in get_nodes_in_group("people"):
		if actor is Node3D:
			_edit(actor,"visible",false)
	var effect = program.new()
	effect.moving = true
	report["initial"] = effect.prepare(path,b,cam,vp.size)
	var live := Compositor.new()
	live.compositor_effects = [effect]
	cam.compositor = live
	await _draw(7)
	if effect.error!="" or effect.frames<1:
		push_error("Moving daylight pass unavailable: "+effect.error)
		quit(6)
		return
	for key in ["entry","bar","wall","board","breach"]:
		if key=="bar" or key=="wall":
			var from := cam.global_transform
			var start_fov := cam.fov
			_frame(BAR if key=="bar" else SIDE)
			var to := cam.global_transform
			var end_fov := cam.fov
			var steps := 6 if quick else 24
			for i in steps:
				var t := float(i+1)/steps
				cam.global_transform = from.interpolate_with(to,t)
				cam.fov = lerpf(start_fov,end_fov,t)
				await RenderingServer.frame_post_draw
				var intended := b.global_transform.affine_inverse()*cam.global_transform
				var actual: Transform3D = effect.last_pose
				report.path.append({"leg":key,"step":i+1,"frame":effect.frames,
					"metres":actual.origin.distance_to(intended.origin),
					"axis_error":actual.basis.z.distance_to(intended.basis.z)})
				await process_frame
			print("OCC motion ",report.path.back())
		var change := {}
		if key in ["board","breach"]:
			paused = false
			await physics_frame
			if not _break_wall(key=="board"):
				quit(3)
				return
			var previous: int = effect.frames
			change = effect.damage(b)
			if change.is_empty():
				push_error("No members removed from the grid")
				quit(7)
				return
			change["case"] = key
			change["before"] = previous
			await RenderingServer.frame_post_draw
			change["delay_frames"] = effect.first_frame-previous
			print("OCC update ",change)
			vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
			await _ticks(180)
			var ss = shafts_api.find(self)
			if ss:
				ss.redo()
			await _ticks(75)
			await room_api.settle(self)
			paused = true
			change["followup"] = effect.damage(b)
			vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
			report.changes.append(change)
		await _draw(6)
		cam.compositor = null
		await _draw(5)
		await _capture(key,"A",12.0)
		cam.compositor = live
		await _draw(5)
		await _capture(key,"B",12.0)
		RenderingServer.call_on_render_thread(effect.read_field)
		await _draw(3)
		shots.back()["field"] = effect.reading
		print("OCC field ",key," ",effect.reading)
		if key in ["bar","board","breach"]:
			# Independent restamp from Western. At the bar also test the old
			# fixed-camera resolve against the moving lens with detail off.
			if key=="bar":
				RenderingServer.call_on_render_thread(effect.set.bind("detail",false))
				await _draw(5)
				await _capture(key,"plain",12.0)
				RenderingServer.call_on_render_thread(effect.set.bind("detail",true))
			var check = program.new()
			var control := Compositor.new()
			control.compositor_effects = [check]
			var info: Dictionary = check.prepare(path,b,cam,vp.size)
			cam.compositor = control
			await _draw(6)
			if key=="bar":
				await _capture(key,"lab1",12.0)
			RenderingServer.call_on_render_thread(check.read_field)
			await _draw(3)
			info["match"] = check.snapshot.size()==22880*48 and check.snapshot==effect.snapshot
			print("OCC full ",key," ",info)
			shots.back()["control"] = info
			cam.compositor = live
			await _draw(2)
			RenderingServer.call_on_render_thread(check.release)
		FileAccess.open(out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	cam.compositor = null
	await _draw(3)
	RenderingServer.call_on_render_thread(effect.release)
	await _draw(3)
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(self)

# Lab 03. The same Lab 02 field and paused world serve all five captures.
func _surfaces(program: GDScript, path: String, attrs: CameraAttributes) -> void:
	var study := GDScript.new()
	study.source_code = FileAccess.get_file_as_string(path.path_join("surfaces.gd"))
	if study.reload()!=OK:
		quit(5)
		return
	var surface = study.new()
	report.method = "surfaces-v1"
	_frame(BAR)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	await _draw(18)
	paused = true
	for actor in get_nodes_in_group("people"):
		if actor is Node3D:
			_edit(actor,"visible",false)
	await _draw(10)
	var effect = program.new()
	effect.moving = true
	report["initial"] = effect.prepare(path,b,cam,vp.size)
	var live := Compositor.new()
	live.compositor_effects = [effect]
	cam.compositor = live
	await _draw(11)
	if effect.error!="" or effect.frames<1:
		push_error("Lab 02 compositor unavailable")
		quit(6)
		return
	var mark := undo.size()
	for mode in ["lab2","materials","both","lighting","reset"]:
		var changes := {}
		if mode in ["materials","both"]:
			changes = surface.materials(self)
		if mode in ["lighting","both"]:
			changes.merge(surface.lighting(self))
		await _draw(8 if quick else 14)
		await _capture("bar",mode,12.0)
		var row: Dictionary = shots.back()
		row["changes"] = changes
		row["exposure"] = [env.tonemap_exposure,attrs.exposure_multiplier if attrs else 1.0]
		row["automatic"] = attrs.auto_exposure_enabled if attrs else false
		row["frame"] = effect.frames
		row["generation"] = effect.generation
		print("OCC surface ",mode," ",changes)
		for lamp in added:
			lamp.free()
		added.clear()
		_restore(mark)
		FileAccess.open(out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	cam.compositor = null
	await _draw(3)
	RenderingServer.call_on_render_thread(effect.release)
	await _draw(3)
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(self)

# Compare the same counter with the released pair and the new assets.
func _barware(program: GDScript, path: String, attrs: CameraAttributes) -> void:
	var folder := OS.get_environment("OCC_BARWARE")
	var setup := GDScript.new()
	setup.source_code = FileAccess.get_file_as_string(path.path_join("surfaces.gd"))
	var kit := GDScript.new()
	kit.source_code = FileAccess.get_file_as_string(folder.path_join("barware.gd"))
	if setup.reload()!=OK or kit.reload()!=OK:
		quit(5)
		return
	var bottle := b.find_child("LiquorQuart7",true,false) as Node3D
	var shot := b.find_child("ShotGlass7",true,false) as Node3D
	if not bottle or not shot:
		push_error("Expected original props on the Occidental counter")
		quit(6)
		return
	report.method = "barware-v1"
	var pair := [Vector3(3.22,2.31,8.90),Vector3(2.65,2.182,8.73),36.0]
	var close := [Vector3(3.015,2.195,8.55),Vector3(2.686,2.084,8.699),27.0]
	_frame(pair)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	await _draw(15)
	paused = true
	for actor in get_nodes_in_group("people"):
		if actor is Node3D:
			_edit(actor,"visible",false)
	var surface = setup.new()
	var optical := OS.get_environment("OCC_OPTICS")
	if optical.is_empty():
		report["materials"] = surface.materials(self)
		report["lights"] = surface.lighting(self)
	var lens := CameraAttributesPractical.new()
	lens.exposure_multiplier = attrs.exposure_multiplier if attrs else 1.0
	lens.dof_blur_far_enabled = true
	lens.dof_blur_far_transition = .65
	lens.dof_blur_amount = .055
	cam.attributes = lens
	# Move the original glass beside the bottle so both fit the close lens.
	var anchor := Vector3(2.60,2.045,8.80)
	var cup := Vector3(2.732,2.045,8.676)
	# The exported bottle's opaque parts live in shared batches, separately
	# from its transparent shell. Save only the overlapping liquor instances.
	var attachments := []
	var dressing := b.find_child("DressingBatch",true,false)
	for node in dressing.find_children("*","MultiMeshInstance3D",true,false):
		var mm: MultiMesh = node.multimesh
		var mat = mm.mesh.surface_get_material(0)
		if node.material_override:
			mat = node.material_override
		if not mat or mat.resource_name not in ["pbr_booze_bottles","pbr_booze_labels"]:
			continue
		var local: Transform3D = b.global_transform.affine_inverse()*node.global_transform
		for i in mm.instance_count:
			var pose := mm.get_instance_transform(i)
			var centre: Vector3 = local*pose*mm.mesh.get_aabb().get_center()-anchor
			if absf(centre.x)<.06 and absf(centre.z)<.06 and centre.y>=0 and centre.y<.30:
				attachments.append([mm,i,pose])
				print("OCC attachment ",node.name," ",centre)
	report["attachments"] = attachments.size()
	if not optical.is_empty():
		bottle.hide()
		shot.hide()
		for part in attachments:
			var pose: Transform3D = part[2]
			pose.origin.y -= 50.
			part[0].set_instance_transform(part[1],pose)
		var item = kit.new()
		b.add_child(item)
		item.position = anchor
		if not item.populate(folder,0):
			quit(7)
			return
		var study := GDScript.new()
		study.source_code = FileAccess.get_file_as_string(optical.path_join("study.gd"))
		if study.reload()!=OK:
			quit(8)
			return
		await study.new().run(self,item,optical,lens,pair,close)
		return
	var effect = program.new()
	effect.moving = true
	report["initial"] = effect.prepare(path,b,cam,vp.size)
	var live := Compositor.new()
	live.compositor_effects = [effect]
	cam.compositor = live
	# Matched inspection lights. Keep the meter and background unchanged.
	_pool(Vector3(3.48,2.97,8.15),anchor+Vector3(.06,.1,0),Color(.85,.92,1.),.87,2.8,45.)
	_pool(Vector3(2.24,2.74,9.42),anchor+Vector3(.04,.07,0),Color(1.,.72,.42),.67,2.4,42.)
	for light in added:
		light.light_volumetric_fog_energy = 0.
		light.light_size = .042
		light.light_specular = .026
	print("OCC original ",b.to_local(bottle.global_position)," ",b.to_local(shot.global_position))
	shot.global_position = b.to_global(cup)
	var tiers := []
	for i in 3:
		var item = kit.new()
		b.add_child(item)
		item.visible = false
		if not item.populate(folder,i):
			push_error("Cannot open barware tier "+str(i))
			quit(7)
			return
		item.position = anchor
		item.get_node("Tumbler").position = cup-anchor
		tiers.append(item)
	for view in ["pair","detail"]:
		_frame(pair if view=="pair" else close)
		lens.dof_blur_far_distance = .75 if view=="pair" else .50
		for mode in (["original","hero","medium","far","reset"] if view=="pair" else ["original","hero"]):
			var index := ["hero","medium","far"].find(mode)
			bottle.visible = index<0
			shot.visible = index<0
			for part in attachments:
				var pose: Transform3D = part[2]
				if index>=0:
					pose.origin.y -= 50.
				part[0].set_instance_transform(part[1],pose)
			for i in 3:
				tiers[i].visible = i==index
			await _draw(8 if quick else 16)
			if effect.error!="" or effect.frames<1:
				push_error("Missing daylight field")
				quit(8)
				return
			await _capture(view,mode,12.0)
			var row: Dictionary = shots.back()
			row["focus"] = lens.dof_blur_far_distance
			row["exposure"] = [env.tonemap_exposure,lens.exposure_multiplier]
			row["generation"] = effect.generation
			row["triangles"] = 0 if index<0 else tiers[index].triangles
			row["render_frame"] = effect.frames
			FileAccess.open(out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	cam.compositor = null
	await _draw(3)
	RenderingServer.call_on_render_thread(effect.release)
	await _draw(2)
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(self)
