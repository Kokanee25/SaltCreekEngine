extends RefCounted

var lighting

const WINDOW := [Vector3(2.855,2.143,9.02),Vector3(2.732,2.081,8.676),23.]
const COUNTER := [Vector3(2.958,2.244,8.849),Vector3(2.71,2.079,8.68),24.]
const SERVE := [Vector3(3.024,2.246,9.285),Vector3(2.681,2.131,8.736),38.]
const RAIL := [Vector3(3.56,2.47,9.45),Vector3(2.7,2.064,8.78),46.]

func run(h,item,folder: String,lens,pair,close) -> void:
	var glass := folder.get_base_dir().path_join("glass")
	var script := GDScript.new()
	script.source_code = FileAccess.get_file_as_string(glass.path_join("optics.gd"))
	if script.reload()!=OK:
		h.quit(5)
		return
	var probe = script.new()
	h.b.add_child(probe)
	h.report.method = "counter-v1"
	lens.dof_blur_far_distance = .75
	h._frame(pair)
	await h._draw(6)
	if not await probe.measure(item,256,h.out):
		h.quit(9)
		return
	h.report["probe"] = probe.stats
	probe.bind_pair(item,glass)
	probe.select(true,true,true,true)
	var original: MeshInstance3D
	var root: Node = h.b.get_node("Furnishings/ValleySaloonBar1")
	for part in root.find_children("*","MeshInstance3D",true,false):
		var box: AABB = (h.b.global_transform.affine_inverse()*part.global_transform)*part.get_aabb()
		if box.size.distance_to(Vector3(.84,.065,3.14))<.0001 and box.position.distance_to(Vector3(2.11,1.98,7.08))<.0001:
			if original:
				h.quit(10)
				return
			original = part
	if not original or not original.is_visible_in_tree():
		push_error("Expected one Western 9079 bar slab")
		h.quit(11)
		return
	var kit := OS.get_environment("OCC_BARWARE")
	var program := GDScript.new()
	program.source_code = FileAccess.get_file_as_string(kit.path_join("deck.gd"))
	if program.reload()!=OK:
		h.quit(12)
		return
	var deck = program.new()
	h.b.add_child(deck)
	deck.position = item.position
	var start := Time.get_ticks_usec()
	var extent := Vector2i(384,216) if h.quick else Vector2i(640,360)
	if not deck.prepare(kit,item,h.cam,probe,extent):
		h.quit(13)
		return
	var mirror = deck.mirror
	var rid: RID = mirror.target.get_viewport_rid()
	RenderingServer.viewport_set_measure_render_time(rid,true)
	h.report.deck = {"triangles":deck.triangles,"map_bytes":deck.map_bytes,"width":.84,"length":3.14,
		"load_ms":(Time.get_ticks_usec()-start)/1000.,"mirror_size":[extent.x,extent.y],"reflected_parts":mirror.pairs.size()}
	print("OCC counter ",h.report.deck)
	var lab := OS.get_environment("OCC_IRRADIANCE")
	if not lab.is_empty():
		var receiver := GDScript.new()
		receiver.source_code = FileAccess.get_file_as_string(lab.path_join("receiver.gd"))
		if receiver.reload()!=OK:
			h.quit(14)
			return
		lighting = receiver.new()
		original.hide()
		deck.show_finish(true,true,true,true)
		if not await lighting.prepare(h,deck,lab):
			h.quit(15)
			return
	for entry in [["window",WINDOW,.47],["pair",pair,.75],["serve",SERVE,.81],["rail",RAIL,1.48],["detail",close,.50],["counter",COUNTER,.40]]:
		var key: String = entry[0]
		h._frame(entry[1])
		lens.dof_blur_far_distance = entry[2]
		var modes := ["before","after"]
		if lighting:
			modes = lighting.modes(key,h.quick)
		elif key in ["window","pair"]:
			modes.append_array(["dry","matte","room","reset"])
		for mode in modes:
			var on: bool = mode not in ["before","reset"]
			var reflection: bool = mode in ["after","dry"]
			if lighting:
				lighting.apply_mode(mode)
				reflection = true
			else:
				original.visible = not on
				deck.show_finish(on,on and mode!="dry",on and mode!="matte",reflection)
			mirror.sync()
			# Match the repeated subpixel pattern across material captures.
			# Together with _capture these span 16 or 24 frames.
			await h._draw(14 if lighting else (7 if h.quick else 12))
			await h._capture(key,mode,12.)
			var row: Dictionary = h.shots.back()
			row["mirror_gpu_ms"] = RenderingServer.viewport_get_measured_render_time_gpu(rid) if reflection else 0.
			row["mirror_draws"] = mirror.target.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME) if reflection else 0
			row["viewport_draws"] = h.vp.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
			row["focus"] = lens.dof_blur_far_distance
			row["exposure"] = [h.env.tonemap_exposure,lens.exposure_multiplier]
			row["flags"] = [original.visible,deck.slab.visible,deck.mat.get_shader_parameter("wear"),deck.mat.get_shader_parameter("polished"),mirror.enabled]
			if lighting:
				lighting.record(row)
			elif mode=="after" and key in ["window","pair"]:
				var debug: Image = mirror.target.get_texture().get_image()
				debug.convert(Image.FORMAT_RGBA8)
				debug.linear_to_srgb()
				debug.save_png(h.out.path_join(key+"-mirror.png"))
			FileAccess.open(h.out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(h.report,"  "))
	if not h.quick:
		h.paused = false
		await arc(h,lens,original,deck)
	if lighting:
		await lighting.finish(h)
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(h)

# Keep the first Glass 02 arc so the bottle crosses the glass on the left.
func arc(h,lens,original,deck) -> void:
	var frames := []
	var target := Vector3(2.732,2.078,8.676)
	lens.dof_blur_far_distance = .46
	for mode in ["before","after"]:
		var on: bool = mode=="after"
		if lighting:
			lighting.apply_mode(mode)
		else:
			original.visible = not on
			deck.show_finish(on,on,on,on)
		for i in range(-7,33):
			var t := float(maxi(i,0))/32.
			var a := lerpf(-.64,1.24,t)
			var offset := Vector3(.34*cos(a),.105-.05*t,.34*sin(a))
			h._frame([target+offset,target,24.])
			deck.mirror.sync()
			await RenderingServer.frame_post_draw
			if i<0:
				continue
			var rid: RID = deck.mirror.target.get_viewport_rid()
			var pos: Vector3 = h.cam.global_position
			var echo: Vector3 = deck.mirror.lens.global_position
			var error := Vector3(pos.x-echo.x,pos.y+echo.y-2.*deck.mirror.height,pos.z-echo.z).length()
			frames.append({"mode":mode,"i":i,"view":str(h.cam.global_transform),
				"frame":Engine.get_frames_drawn(),"gpu_ms":RenderingServer.viewport_get_measured_render_time_gpu(h.vp.get_viewport_rid()),
				"mirror_gpu_ms":RenderingServer.viewport_get_measured_render_time_gpu(rid) if deck.mirror.enabled else 0.,
				"mirror_error":error,"mirror":deck.mirror.enabled,"original":original.visible,"slab":deck.slab.visible,
				"exposure":[h.env.tonemap_exposure,lens.exposure_multiplier],"fov":h.cam.fov,
				"focus":lens.dof_blur_far_distance,"pools":h.added.size(),"paused":h.paused})
			if lighting:
				lighting.record(frames.back())
			if i%4==0:
				if h.vp.get_texture().get_image().save_jpg(h.out.path_join("move%d-%s.jpg"%[i,mode]),.94)!=OK:
					h.quit(4)
					return
	h.report["motion"] = frames
	FileAccess.open(h.out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(h.report,"  "))
	print("OCC arc ",frames.size()," frames")
