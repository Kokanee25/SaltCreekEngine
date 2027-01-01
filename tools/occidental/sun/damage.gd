extends SceneTree
## Lighting 10. Repeat the same 96 receiver buffers for all three policies.
## The only capture data passed to a solver are geometry, light, camera
## and the first seven floats per site (position, validity and normal).
const CASES := {"noon":8,"walk":64,"board":8,"slot":8,"breach":8}
const METHODS := ["hashed","exact","cold"]

class Room extends Node3D:
	var rows := []
	func get_members() -> Array:
		return rows

var room := Room.new()
var camera := Camera3D.new()
var program := GDScript.new()
var daylight: String
var source: String
var output: String
var previous := {}
var report := {}
var failure := ""
var ready := false

func _initialize() -> void:
	run.call_deferred()

func frames(n: int) -> void:
	for i in n:
		await process_frame
		RenderingServer.force_draw(false)

func vec(a: Array) -> Vector3:
	return Vector3(a[0],a[1],a[2])

func create(mode: String, sun: PackedByteArray, stats: Dictionary):
	var f = program.new()
	f.gather = true
	f.temporal = true
	f.adaptive = mode!="cold"
	f.member_bits = mode=="exact"
	f.cold_only = mode=="cold"
	f.sun_params = sun
	stats[mode] = f.prepare(daylight,room,camera,Vector2i(1280,720))
	# Preserve the original quaternion used by _index_member. Converting
	# through Basis a second time can change grazing shadow intersections.
	var offset := 8
	for row in room.rows:
		if row.broken or row.kind=="glass":
			continue
		for axis in 4:
			f.solid_data[offset+axis] = row.rotation[axis]
		offset += 12
	if f.adaptive:
		stats[mode]["transfer"] = f.inherit_history(previous.get(mode,{}))
	if f.error!="":
		failure = f.error
	else:
		RenderingServer.call_on_render_thread(f._setup)
	return f

func dispatch(fields: Dictionary, data: PackedByteArray, index: int) -> void:
	for f in fields.values():
		f.rd.buffer_update(f.samples,0,data.size(),data)
	# First use of a shader or buffer can dominate the first timestamp.
	# Repeat pose zero without advancing the camera or either input history.
	if index<0:
		for f in fields.values():
			var saved: PackedByteArray = f.previous_camera
			f.temporal_pass()
			f.temporal_frames = 0
			f.previous_camera = saved
		return
	for j in METHODS.size():
		var mode: String = METHODS[(index+j)%METHODS.size()]
		var f = fields[mode]
		var tag := "solar-%d-"%index+mode
		f.rd.capture_timestamp(tag+"-start")
		f.temporal_pass()
		f.rd.capture_timestamp(tag+"-end")

func collect(fields: Dictionary) -> void:
	fields.hashed.collect()

func save(fields: Dictionary, base: String, final: bool) -> void:
	for mode in METHODS:
		var f = fields[mode]
		var file := base+"."+String(mode)
		var slot: int = f.temporal_frames%2
		var history: PackedByteArray = f.rd.buffer_get_data(f.light_buffers[slot])
		FileAccess.open(file,FileAccess.WRITE).store_buffer(f.rd.buffer_get_data(f.samples))
		FileAccess.open(file+".history",FileAccess.WRITE).store_buffer(history)
		if final and f.adaptive:
			var masks: PackedByteArray = f.rd.buffer_get_data(f.paths[slot])
			FileAccess.open(file+".deps",FileAccess.WRITE).store_buffer(masks)
			previous[mode] = {"sun":f.sun_params,"size":f.sample_size,"camera":f.previous_camera,
				"light":history,"paths":masks,"geometry":f.geometry,"member_tags":f.member_tags}
	ready = true

func segment(key: String, data: Dictionary) -> bool:
	var input := source.path_join(key)
	var dest := output.path_join(key)
	if DirAccess.make_dir_absolute(dest)!=OK:
		return false
	var scene: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(input.path_join("scene.json")))
	room.rows.clear()
	for row in scene.members:
		var q: Array = row.transform.q
		var rotation := Quaternion(q[0],q[1],q[2],q[3]).normalized()
		room.rows.append({"member_id":row.id,"broken":row.broken,"kind":row.kind,"wood":row.wood,
			"rotation":rotation,"size":vec(row.size),"transform":Transform3D(Basis(rotation),vec(row.transform.p))})
	var d := vec(scene.direction)
	var e := vec(scene.radiance)
	var sun := PackedFloat32Array([d.x,d.y,d.z,0.,e.x,e.y,e.z,0.]).to_byte_array()
	var fields := {}
	var stats := {}
	for mode in METHODS:
		fields[mode] = create(mode,sun,stats)
	await frames(3)
	for f in fields.values():
		if f.error!="" or failure!="":
			return false
	var count := 0
	for row in data.path:
		if row["case"]!=key:
			continue
		var name := "%02d"%count
		var points := FileAccess.get_file_as_bytes(input.path_join(name+".bin")).to_float32_array()
		if int(row.i)!=count or points.size()!=160*90*16:
			return false
		for i in range(7,points.size(),16):
			for j in 9:
				points[i+j] = 0.
		for f in fields.values():
			f.params = PackedFloat32Array(row.pose).to_byte_array()
		if count==0:
			RenderingServer.call_on_render_thread(dispatch.bind(fields,points.to_byte_array(),-1))
			await frames(4)
		RenderingServer.call_on_render_thread(dispatch.bind(fields,points.to_byte_array(),count))
		count += 1
		for wait in 12:
			await frames(1)
			RenderingServer.call_on_render_thread(collect.bind(fields))
			if fields.hashed.timings.size()==3*count:
				break
		await frames(1)
		if fields.hashed.timings.size()!=3*count:
			failure = "Missing timestamps at "+name
			return false
		ready = false
		RenderingServer.call_on_render_thread(save.bind(fields,dest.path_join(name),count==CASES[key]))
		await frames(2)
		if not ready:
			return false
	stats["gpu_ms"] = fields.hashed.timings
	report.scenes[key] = stats
	for f in fields.values():
		RenderingServer.call_on_render_thread(f.release)
	await frames(3)
	print("Lighting 10 ",key," ",count," ",stats.exact.transfer)
	return count==CASES[key]

func run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size()!=2 or not DirAccess.dir_exists_absolute(args[1]):
		quit(2)
		return
	source = args[0]
	output = args[1]
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(source.path_join("metrics.json")))
	if data.method!="temporal-v2" or data.build!=9079 or data.path.size()!=96:
		quit(3)
		return
	daylight = get_script().resource_path.get_base_dir().get_base_dir().path_join("daylight")
	program.source_code = FileAccess.get_file_as_string(daylight.path_join("field.gd"))
	if program.reload()!=OK:
		quit(4)
		return
	root.add_child(room)
	root.add_child(camera)
	report = {"scenes":{},"window":[root.size.x,root.size.y],"engine":Engine.get_version_info().string,
		"device":RenderingServer.get_rendering_device().get_device_name()}
	for key in CASES:
		if not await segment(key,data):
			push_error("Invalid replay "+key+" "+failure)
			quit(5)
			return
	FileAccess.open(output.path_join("damage.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	quit(0)
