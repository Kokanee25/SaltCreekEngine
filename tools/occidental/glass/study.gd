extends RefCounted

const WINDOW := [Vector3(2.855,2.143,9.02),Vector3(2.732,2.081,8.676),23.]
const COUNTER := [Vector3(2.958,2.244,8.849),Vector3(2.71,2.079,8.68),24.]
const MODES := {
	"before":[false,false,false,false],
	"after":[true,true,true,true],
	"matte":[true,false,true,true],
	"clear":[true,true,false,true],
	"bare":[true,true,true,false],
	"shadow":[true,true,true,true,false],
	"reset":[false,false,false,false]
}

func run(h,item,folder: String,lens,pair,close) -> void:
	var script := GDScript.new()
	script.source_code = FileAccess.get_file_as_string(folder.path_join("optics.gd"))
	if script.reload()!=OK:
		h.quit(5)
		return
	var probe = script.new()
	h.b.add_child(probe)
	h.report.method = "barware-v2"
	lens.dof_blur_far_distance = .75
	h._frame(pair)
	await h._draw(6)
	if not await probe.measure(item,256,h.out):
		h.quit(9)
		return
	h.report["probe"] = probe.stats
	probe.bind_pair(item,folder)
	for entry in [["window",WINDOW,.47],["counter",COUNTER,.40],["detail",close,.5],["pair",pair,.75]]:
		var name: String = entry[0]
		h._frame(entry[1])
		lens.dof_blur_far_distance = entry[2]
		var modes := ["before","after"]
		if name=="detail":
			modes.append_array(["matte","clear","reset"])
		if name in ["counter","window"]:
			modes.append_array(["bare","shadow","reset"])
		for mode in modes:
			probe.callv("select",MODES[mode])
			await snap(h,lens,item,probe,name,mode)
	if not h.quick:
		h.paused = false
		await sweep(h,lens,probe)
	print("OCC COMPLETE")
	load("res://src/main/game_quit.gd").quit(h)

func snap(h,lens,item,probe,name: String,mode: String) -> void:
	await h._draw(5 if h.quick else 12)
	await h._capture(name,mode,12.)
	var row: Dictionary = h.shots.back()
	row["flags"] = probe.active
	row["focus"] = lens.dof_blur_far_distance
	row["exposure"] = [h.env.tonemap_exposure,lens.exposure_multiplier]
	row["triangles"] = item.triangles
	row["viewport_draws"] = h.vp.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
	FileAccess.open(h.out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(h.report,"  "))

# One new transform per rendered frame. The saved stills use
# synchronous readbacks. The viewport GPU counters omit CPU copy time.
func sweep(h,lens,probe) -> void:
	var target: Vector3 = Vector3(2.732,2.078,8.676)
	var frames := []
	lens.dof_blur_far_distance = .46
	var count := 32
	for mode in ["before","after"]:
		probe.callv("select",MODES[mode])
		for i in range(-6,count+1):
			var t := float(maxi(i,0))/count
			var a := lerpf(-.64,1.24,t)
			var offset := Vector3(.34*cos(a),.105-.05*t,.34*sin(a))
			h._frame([target+offset,target,24.])
			await RenderingServer.frame_post_draw
			if i<0:
				continue
			var rid = h.vp.get_viewport_rid()
			var gpu_ms := RenderingServer.viewport_get_measured_render_time_gpu(rid)
			frames.append({"mode":mode,"i":i,"view":str(h.cam.global_transform),
				"frame":Engine.get_frames_drawn(),"gpu_ms":gpu_ms,"flags":probe.active,
				"exposure":[h.env.tonemap_exposure,lens.exposure_multiplier],"fov":h.cam.fov,
				"focus":lens.dof_blur_far_distance,"pools":h.added.size(),"paused":h.paused})
			if i%4==0:
				var jpg := "move%d-%s.jpg"%[i,mode]
				if h.vp.get_texture().get_image().save_jpg(h.out.path_join(jpg),.94)!=OK:
					h.quit(4)
					return
	h.report["motion"] = frames
	FileAccess.open(h.out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(h.report,"  "))
	print("OCC arc ",frames.size()," frames")
