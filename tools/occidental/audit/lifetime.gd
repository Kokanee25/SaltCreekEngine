extends SceneTree
## Standalone leak reproducer. No project, assets or compositor required.
func _initialize() -> void:
	run.call_deferred()

func run() -> void:
	var opts := OS.get_cmdline_user_args()
	if opts.size()!=2 or int(opts[0])<1 or int(opts[1])<0:
		push_error("Specify the number of worlds and probes per world.")
		quit(2)
		return
	for i in int(opts[0]):
		await draw_world(int(opts[1]))
	print("AUDIT complete worlds ",opts[0])
	quit()

func draw_world(count: int) -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(320,180)
	vp.own_world_3d = true
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(vp)
	var cam := Camera3D.new()
	vp.add_child(cam)
	var box := MeshInstance3D.new()
	box.mesh = BoxMesh.new()
	vp.add_child(box)
	box.position.z = -3.
	for index in count:
		var probe := ReflectionProbe.new()
		probe.position.x = index * .1
		vp.add_child(probe)
	for i in 48:
		await process_frame
	print("AUDIT probe count ",count," draws ",vp.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME))
	vp.disable_3d = true
	vp.size = Vector2i(64,64)
	vp.render_target_update_mode = SubViewport.UPDATE_ONCE
	for i in 5:
		await process_frame
	vp.queue_free()
	for i in 24:
		await process_frame
