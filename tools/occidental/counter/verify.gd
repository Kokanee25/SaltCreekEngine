extends SceneTree
## Run using Forward+ after importing the extracted kit in a scratch project.
func _initialize() -> void:
	check.call_deferred()

func check() -> void:
	var eye := Camera3D.new()
	root.add_child(eye)
	eye.position = Vector3(.54,.30,.56)
	eye.look_at(Vector3(.05,.08,-.03))
	eye.fov = 42.
	var scene := load("res://Counter/Counter.tscn") as PackedScene
	if not scene:
		quit(1)
		return
	var rig = scene.instantiate()
	root.add_child(rig)
	for i in 24:
		await process_frame
	if not rig.deck or not rig.deck.mirror or not rig.deck.mirror.enabled:
		quit(2)
		return
	var d = rig.deck
	var box: AABB = d.slab.mesh.get_aabb()
	if box.size.distance_to(Vector3(.84,.065,3.14))>.00001 or absf(box.end.y)>.00001:
		quit(3)
		return
	if d.triangles!=3468 or d.mirror.pairs.size()!=6 or d.mat.shader.get_shader_uniform_list().size()<11:
		quit(4)
		return
	for step in 5:
		eye.position.z -= .055
		eye.look_at(Vector3(.05,.08,-.03))
		await process_frame
		await RenderingServer.frame_post_draw
		var reflected: Camera3D = d.mirror.lens
		if absf(reflected.position.y+eye.position.y)>.0001 or absf(reflected.position.z-eye.position.z)>.0001:
			quit(5)
			return
	var img: Image = d.mirror.target.get_texture().get_image()
	if not img.get_used_rect().has_area():
		quit(6)
		return
	print("PASS counter kit ",box," ",d.triangles," triangles ",d.map_bytes," map bytes")
	quit()
