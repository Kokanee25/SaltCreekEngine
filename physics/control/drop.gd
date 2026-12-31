# Run from a clean project with Godot 4.7.2. No Western data required.
extends SceneTree

func box(body, pos, size):
	var c = CollisionShape3D.new()
	c.shape = BoxShape3D.new()
	c.shape.size = size
	body.position = pos
	body.add_child(c)
	root.add_child(body)

func _initialize():
	run.call_deferred()

func run():
	box(StaticBody3D.new(), Vector3(0,-0.5,0), Vector3(10,1,10))
	var block = RigidBody3D.new()
	block.mass = 8
	block.physics_material_override = PhysicsMaterial.new()
	block.physics_material_override.friction = 0.8
	block.physics_material_override.bounce = 0.05
	block.continuous_cd = true
	block.linear_velocity = Vector3(0.4,0,0)
	box(block, Vector3(0,2,0), Vector3(1.2,0.25,0.5))
	var frames = []
	for t in 181:
		if t > 0: await physics_frame
		var p = block.global_position
		var v = block.linear_velocity
		var q = block.global_basis.get_rotation_quaternion()
		frames.append([t,[p.x,p.y,p.z],[v.x,v.y,v.z],[q.x,q.y,q.z,q.w],block.sleeping])
	var output = FileAccess.open(OS.get_cmdline_user_args()[0],FileAccess.WRITE)
	output.store_string(JSON.stringify(frames,"",true,true))
	output.close()
	quit()
