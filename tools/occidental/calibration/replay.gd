extends SceneTree
## Replays a private 9079 member export through the same GPU code as the game lab.
const BOARD := "valley_saloon/side/siding/c24_0"

class Room extends Node3D:
	var rows := []
	func get_members() -> Array:
		return rows

var room := Room.new()
var camera := Camera3D.new()
var output: String
var daylight: String
var program := GDScript.new()
var timings := {}
var board: Dictionary
var report := {}
var solar := PackedByteArray()

func _initialize() -> void:
	_run.call_deferred()

func vec(a: Array) -> Vector3:
	return Vector3(a[0],a[1],a[2])

func make(passes: int):
	var f = program.new()
	f.moving = true
	f.sun_params = solar
	f.material_field = passes==8 and solar.is_empty()
	f.passes = passes
	var stats: Dictionary = f.prepare(daylight,room,camera,Vector2i(640,360))
	print("Stamp ",stats)
	report["remaining" if board.broken else "solid"] = stats.solid_cells
	RenderingServer.call_on_render_thread(f._setup)
	await frames(3)
	return f

func frames(n: int) -> void:
	for i in n:
		await process_frame
		RenderingServer.force_draw(false)

func trace(f, tag: String) -> void:
	print("Trace ",tag)
	f.rd.capture_timestamp(tag+"-start")
	f._trace_pass()
	f.rd.capture_timestamp(tag+"-end")

func collect() -> void:
	var rd := RenderingServer.get_rendering_device()
	var starts := {}
	for i in rd.get_captured_timestamps_count():
		var name := rd.get_captured_timestamp_name(i)
		var time := rd.get_captured_timestamp_gpu_time(i)
		if name.begins_with("atlas0"):
			print("Probe clock ",name," ",time)
		if name.ends_with("-start"):
			starts[name.trim_suffix("-start")] = time
		var tag := name.trim_suffix("-end")
		# Godot 4.7 Vulkan timestamp_query_result_to_time returns nanoseconds.
		if name.ends_with("-end") and starts.has(tag):
			timings[tag] = (time-starts[tag])/1e6

func measure(f, tag: String) -> void:
	RenderingServer.call_on_render_thread(trace.bind(f,tag))
	for i in 12:
		await frames(1)
		RenderingServer.call_on_render_thread(collect)
		if timings.has(tag):
			break
	await frames(1)

func save_atlas(f) -> void:
	var bytes: PackedByteArray = f.rd.texture_get_data(f.atlas,0)
	FileAccess.open(output.path_join("field.f16"),FileAccess.WRITE).store_buffer(bytes)

func snapshot(f) -> void:
	f.read_field()
	if not solar.is_empty():
		f.snapshot.append_array(f.rd.buffer_get_data(f.sun_field))

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var sun := args.size()==3 and args[2]=="--sun"
	if (args.size()!=2 and not sun) or not DirAccess.dir_exists_absolute(args[1]):
		quit(2)
		return
	output = args[1]
	daylight = get_script().resource_path.get_base_dir().get_base_dir().path_join("daylight")
	program.source_code = FileAccess.get_file_as_string(daylight.path_join("field.gd"))
	if program.reload()!=OK:
		quit(3)
		return
	var input = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	var rows: Array = input.members if sun else input
	if sun:
		var d := vec(input.direction)
		var e := vec(input.radiance)
		if not d.is_normalized() or d.y<=0 or e[e.min_axis_index()]<=0 or not input.missing.is_empty():
			quit(6)
			return
		solar = PackedFloat32Array([d.x,d.y,d.z,0.,e.x,e.y,e.z,0.]).to_byte_array()
		report["direction"] = input.direction
		report["energy"] = input.radiance
	root.add_child(room)
	root.add_child(camera)
	for row in rows:
		var basis: Basis
		if sun:
			var q: Array = row.transform.q
			basis = Basis(Quaternion(q[0],q[1],q[2],q[3]).normalized())
		else:
			var b: Array = row.transform.basis
			basis = Basis(vec(b[0]),vec(b[1]),vec(b[2]))
		var pose := Transform3D(basis,vec(row.transform.p))
		var m := {"member_id":row.id,"broken":row.broken,"kind":row.kind,"wood":row.wood,
			"size":vec(row.size),"transform":pose}
		room.rows.append(m)
		if row.id==BOARD:
			board = m
	if (rows.size()!=7025 and not sun) or board.is_empty() or board.broken:
		quit(4)
		return
	report["device"] = RenderingServer.get_rendering_device().get_device_name()
	report["engine"] = Engine.get_version_info().string
	report["members"] = rows.size()
	report["window"] = [root.size.x,root.size.y]
	report["changes"] = []
	var atlas = await make(8)
	for i in 8:
		await measure(atlas,"atlas%d"%i)
	if not sun:
		RenderingServer.call_on_render_thread(save_atlas.bind(atlas))
	RenderingServer.call_on_render_thread(atlas.read_field)
	await frames(4)
	report["intact"] = atlas.reading
	RenderingServer.call_on_render_thread(atlas.release)
	var field = await make(1)
	var reference: PackedByteArray
	for i in 6:
		# Reset both the occupancy grid and all path bounds before every release.
		if i>0:
			board.broken = false
			RenderingServer.call_on_render_thread(field.release)
			field = await make(1)
		await measure(field,"full%d"%i)
		board.broken = true
		var row: Dictionary = field.damage(room)
		await frames(2)
		await measure(field,"board%d"%i)
		RenderingServer.call_on_render_thread(snapshot.bind(field))
		await frames(4)
		row["retraced"] = field.reading.retraced
		if i==0:
			reference = field.snapshot
		row["repeat"] = reference==field.snapshot
		report.changes.append(row)
		print("Board ",i," ",row," timestamps ",timings)
	RenderingServer.call_on_render_thread(field.release)
	var check = await make(1)
	await measure(check,"removed")
	RenderingServer.call_on_render_thread(snapshot.bind(check))
	await frames(4)
	report["match"] = reference==check.snapshot and reference.size()==22880*(144 if sun else 48)
	report["gpu_ms"] = timings
	RenderingServer.call_on_render_thread(check.release)
	await frames(3)
	FileAccess.open(output.path_join("solar-replay.json" if sun else "replay.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	print("Completed ",report.match)
	quit(0 if report.match and timings.size()==21 else 5)
