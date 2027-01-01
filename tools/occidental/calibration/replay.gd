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
var temporal := false
var gather := false
var receivers := PackedByteArray()
var target := Vector2i(640,360)

func _initialize() -> void:
	_run.call_deferred()

func vec(a: Array) -> Vector3:
	return Vector3(a[0],a[1],a[2])

func make(passes: int):
	var f = program.new()
	f.moving = true
	f.gather = gather
	f.temporal = temporal
	f.sun_params = solar
	f.material_field = passes==8 and solar.is_empty()
	f.passes = passes
	var stats: Dictionary = f.prepare(daylight,room,camera,target)
	print("Stamp ",stats)
	report["remaining" if board.get("broken",false) else "solid"] = stats.solid_cells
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
	if temporal and tag.begins_with("filter"):
		f.temporal_pass()
	elif gather:
		f.gather_slice(0,receivers.size()>>6,tag.begins_with("voxel"),2)
	else:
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

func seed(f) -> void:
	f.rd.buffer_update(f.samples,0,receivers.size(),receivers)

func save_result(f, name: String) -> void:
	var values: PackedByteArray = f.rd.buffer_get_data(f.samples)
	FileAccess.open(output.path_join(name+".bin"),FileAccess.WRITE).store_buffer(values)

func replay_gather() -> void:
	var field = await make(1)
	if field.error!="" or field.sample_bytes!=receivers.size():
		quit(7)
		return
	for key in (["gather","filter"] if temporal else ["voxel","gather"]):
		RenderingServer.call_on_render_thread(seed.bind(field))
		await frames(2)
		for i in 4:
			await measure(field,key+str(i))
		RenderingServer.call_on_render_thread(save_result.bind(field,key))
		await frames(3)
	RenderingServer.call_on_render_thread(field.release)
	await frames(3)
	report["gpu_ms"] = timings
	FileAccess.open(output.path_join("gather-replay.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	print("Gather ",timings)
	quit(0 if timings.size()==8 else 8)

# Time the paired passes on captured inputs without drawing Western.
# The live callback may miss timestamps between asynchronous readbacks.
func replay_adaptive(folder: String) -> void:
	var key := folder.get_file()
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(folder.get_base_dir().path_join("metrics.json")))
	if data.method!="temporal-v2" or not data.scenes.has(key):
		quit(9)
		return
	var f = program.new()
	f.gather = true
	f.temporal = true
	f.adaptive = true
	f.sun_params = solar
	report["grid"] = f.prepare(daylight,room,camera,target)
	var transfer: Dictionary = data.scenes[key].transfer
	f.dirty.resize(128)
	var prior := ""
	for row in data.path:
		if row["case"]==key:
			break
		prior = folder.get_base_dir().path_join(row["case"]).path_join("%02d"%int(row.i))
		f.previous_camera = PackedFloat32Array(row.pose).to_byte_array()
	if transfer.carry:
		for bit in transfer.tags:
			var tag := int(bit)
			f.dirty[tag>>3] |= 1<<(tag&7)
		f.seed_light = FileAccess.get_file_as_bytes(prior+".history")
		f.seed_paths = FileAccess.get_file_as_bytes(prior+".deps")
		if f.seed_light.size()!=f.sample_bytes or f.seed_paths.size()!=2*f.sample_bytes:
			quit(10)
			return
	RenderingServer.call_on_render_thread(f._setup)
	await frames(3)
	var count := 0
	for row in data.path:
		if row["case"]!=key:
			continue
		f.params = PackedFloat32Array(row.pose).to_byte_array()
		receivers = FileAccess.get_file_as_bytes(folder.path_join("%02d.bin"%count))
		if receivers.size()!=f.sample_bytes or int(row.i)!=count or f.error!="":
			quit(11)
			return
		RenderingServer.call_on_render_thread(seed.bind(f))
		await frames(2)
		RenderingServer.call_on_render_thread(f._compare)
		count += 1
		for wait in 12:
			await frames(1)
			RenderingServer.call_on_render_thread(f.collect)
			if f.timings.size()==count*2:
				break
		await frames(1)
		if f.timings.size()!=count*2 or f.error!="":
			push_error("Missing paired timestamps on "+key+" "+str(count))
			quit(12)
			return
	RenderingServer.call_on_render_thread(f.release)
	await frames(3)
	report["gpu_ms"] = f.timings
	FileAccess.open(output.path_join(key+"-paired.json"),FileAccess.WRITE).store_string(JSON.stringify(report,"  "))
	print("Paired ",key," ",count)
	quit(0 if count==(64 if key=="walk" else 8) else 13)

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var adaptive := args.size()==3 and args[2]=="--adaptive"
	temporal = adaptive or (args.size()==3 and args[2]=="--temporal")
	gather = temporal or (args.size()==3 and args[2]=="--gather")
	var sun := gather or (args.size()==3 and args[2]=="--sun")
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
		if not d.is_normalized() or d.y<=0 or e[e.min_axis_index()]<=0 or (not gather and not input.missing.is_empty()):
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
	if rows.is_empty() or (rows.size()!=7025 and not sun) or (not gather and (board.is_empty() or board.broken)):
		quit(4)
		return
	report["device"] = RenderingServer.get_rendering_device().get_device_name()
	report["engine"] = Engine.get_version_info().string
	report["members"] = rows.size()
	report["window"] = [root.size.x,root.size.y]
	report["changes"] = []
	if gather:
		target = Vector2i(int(input.width),int(input.height))
		if adaptive:
			await replay_adaptive(args[0].get_base_dir())
			return
		if temporal:
			var side := Vector3(7.85,2.55,8.65)
			camera.position = side
			camera.look_at(Vector3(11.40,2.05,5.70))
			camera.fov = 73.
		receivers = FileAccess.get_file_as_bytes(args[0].get_base_dir().path_join("samples.bin"))
		await replay_gather()
		return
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
