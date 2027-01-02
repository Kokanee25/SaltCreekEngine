extends RefCounted
## Lighting 08. The 128-path and offline controls never feed live history.
const ENTRY := [Vector3(11.46,2.52,1.38),Vector3(2.55,2.4,9.6),72.]
const CHECKS := [0,7,15,23,35,36,37,38,39,55,63]
var adaptive := OS.get_environment("OCC_ADAPTIVE")=="1"
var last := {}
var ready := false
var failure := ""

func write_buffer(f, rid: RID, name: String) -> void:
	var data: PackedByteArray = f.rd.buffer_get_data(rid)
	if data.size()!=f.sample_bytes:
		failure = "Incorrect sample size"
		return
	FileAccess.open(name,FileAccess.WRITE).store_buffer(data)

func record(f,base: String,control: bool,save: bool) -> void:
	write_buffer(f,f.samples,base+".bin")
	write_buffer(f,f.light_buffers[f.temporal_frames%2],base+".history")
	if adaptive:
		f.collect()
		write_buffer(f,f.control_samples,base+".baseline")
		write_buffer(f,f.control_history[f.temporal_frames%2],base+".prior")
		if save:
			var masks: PackedByteArray = f.rd.buffer_get_data(f.paths[f.temporal_frames%2])
			FileAccess.open(base+".deps",FileAccess.WRITE).store_buffer(masks)
			last = {"geometry":f.geometry,"sun":f.sun_params,"size":f.sample_size,
				"camera":f.previous_camera,"paths":masks,
				"light":f.rd.buffer_get_data(f.light_buffers[f.temporal_frames%2])}
	if control:
		# Reuse the same positions only after capturing the live result.
		# The next frame replaces these samples from depth before tracing.
		f.gather_slice(0,f.sample_bytes>>6,false,2)
		write_buffer(f,f.samples,base+".control")
	ready = true

func pose(h,key: String,step: int) -> void:
	if key!="walk":
		h._frame(h.BAR if key=="noon" else h.SIDE)
		return
	var first := step<24
	h._frame(ENTRY if first else h.BAR)
	var start: Transform3D = h.cam.global_transform
	var lens: float = h.cam.fov
	h._frame(h.BAR if first else h.SIDE)
	var t := clampf((step-7.)/16. if first else (step-23.)/32.,0.,1.)
	h.cam.global_transform = start.interpolate_with(h.cam.global_transform,t)
	h.cam.fov = lerpf(lens,h.cam.fov,t)

func run(h,program: GDScript,path: String,attrs,fixture) -> void:
	h.report.method = "temporal-v2" if adaptive else "temporal-v1"
	h.report["scenes"] = {}
	h.report["path"] = []
	var ss = h.shafts_api.find(h)
	for person in h.get_nodes_in_group("people"):
		if person is Node3D:
			h._edit(person,"visible",false)
	for key in ["noon","walk","board","slot","breach"]:
		var hour := 12. if key=="noon" else 16.75
		var dir: String = h.out.path_join(key)
		DirAccess.make_dir_absolute(dir)
		h.vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
		h.paused = false
		pose(h,key,0)
		h.clock.set_time(hour)
		if key in ["board","slot","breach"]:
			await h.physics_frame
			var ok: bool = h._break_wall() if key=="breach" else fixture.shot(h,key=="board")
			if not ok:
				h.quit(28)
				return
			await h._ticks(180)
		h.rl.redo()
		if ss:
			ss.redo()
		await h._ticks(90)
		await h.room_api.settle(h)
		h.vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		await h._draw(18 if key=="noon" else 6)
		h.paused = true
		h.vp.render_target_update_mode = SubViewport.UPDATE_DISABLED
		h.env.tonemap_exposure = h.report.exposure[0]
		if attrs:
			attrs.auto_exposure_enabled = false
			attrs.exposure_multiplier = h.report.exposure[1]
		var source: DirectionalLight3D = h.clock.sun
		var light: Color = source.light_color.srgb_to_linear()*source.light_energy
		var energy := Vector3(light.r,light.g,light.b)
		var direction: Vector3 = (h.b.global_basis.inverse()*source.global_basis.z).normalized()
		var info: Dictionary = fixture.snapshot(h,dir,direction,energy)
		# Lighting 08 always starts cold. Lighting 09 checks the full solid diff.
		var field = program.new()
		field.passes = 8
		field.moving = true
		field.gather = true
		field.temporal = true
		field.adaptive = adaptive
		field.mode = 4
		field.sun_params = PackedFloat32Array([direction.x,direction.y,direction.z,0.,energy.x,energy.y,energy.z,0.]).to_byte_array()
		info["grid"] = field.prepare(path,h.b,h.cam,h.vp.size)
		if adaptive:
			info["transfer"] = field.inherit_history(last)
		info["hour"] = hour
		h.report.scenes[key] = info
		print("OCC temporal ",key," ",info)
		var live := Compositor.new()
		live.compositor_effects = [field]
		h.cam.compositor = live
		var length := 64 if key=="walk" else 8
		for i in range(1-field.passes,length):
			pose(h,key,maxi(0,i))
			h.vp.render_target_update_mode = SubViewport.UPDATE_ONCE
			await RenderingServer.frame_post_draw
			if field.error!="" or field.temporal_frames!=maxi(0,i+1):
				push_error("Temporal frame mismatch %d / %d "%[i,field.temporal_frames]+field.error)
				h.quit(29)
				return
			if i<0:
				await h.process_frame
				continue
			var expected: Transform3D = h.b.global_transform.affine_inverse()*h.cam.global_transform
			var actual: Transform3D = field.last_pose
			var base := dir.path_join("%02d"%i)
			var control := i in CHECKS
			ready = false
			RenderingServer.call_on_render_thread(record.bind(field,base,control,i==length-1))
			var img: Image = h.vp.get_texture().get_image()
			if img.save_jpg(base+".jpg",.90)!=OK:
				h.quit(30)
				return
			for attempt in 4:
				await h.process_frame
				if ready:
					break
			if not ready or failure!="":
				push_error("Temporal readback failed "+failure)
				h.quit(31)
				return
			h.report.path.append({"case":key,"i":i,"control":control,"frames":field.temporal_frames,
				"metres":expected.origin.distance_to(actual.origin),"axis":expected.basis.z.distance_to(actual.basis.z),
				"pose":Array(field.params.to_float32_array().slice(0,20)),
				"exposure":[h.env.tonemap_exposure,attrs.exposure_multiplier if attrs else 1.]})
			if control:
				print("OCC temporal sample ",key," ",i)
		h.cam.compositor = null
		if adaptive:
			for wait in 6:
				RenderingServer.call_on_render_thread(field.collect)
				await h._draw(1)
			info["timings"] = field.timings
		else:
			await h._draw(3)
		RenderingServer.call_on_render_thread(field.release)
		await h._draw(3)
		fixture.save(h.out.path_join("metrics.json"),h.report)
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(h)
