# Public two-slab control. Run via tools/check_contact_pair.py.
# First contact only. One axis-aligned body with no initial spin.
extends SceneTree

func _initialize():
	call_deferred("run")

func add_box(body, size, center):
	var col := CollisionShape3D.new()
	col.shape = BoxShape3D.new()
	col.shape.size = size
	body.add_child(col)
	body.position = center
	root.add_child(body)

func run():
	var a := OS.get_cmdline_user_args()
	assert(a.size() == 4)
	var height := float(a[0])
	var v := float(a[1])
	var shift := float(a[2])
	var step := float(a[3])
	var sides := []
	for x in [-0.75, 0.75]:
		var slab := StaticBody3D.new()
		var y := -0.15 + (step if x > 0 else 0.0)
		add_box(slab, Vector3(1.5, 0.3, 1.5), Vector3(x, y, 0))
		sides.append(slab)
	await physics_frame
	var body := RigidBody3D.new()
	body.mass = 100
	body.contact_monitor = true
	body.max_contacts_reported = 4
	body.continuous_cd = true
	body.linear_velocity = Vector3(0, v, 0)
	var mat := PhysicsMaterial.new()
	mat.friction = 0.8
	mat.bounce = 0.05
	body.physics_material_override = mat
	add_box(body, Vector3(0.8, 0.6, 0.6), Vector3(shift, height, 0))
	for tick in range(1, 50):
		var incoming := body.linear_velocity
		await physics_frame
		var st := PhysicsServer3D.body_get_direct_state(body.get_rid())
		if st.get_contact_count() == 0:
			continue
		var counts := [0, 0]
		var sums := [Vector3.ZERO, Vector3.ZERO]
		var energies := [0.0, 0.0]
		for i in st.get_contact_count():
			var side := sides.find(st.get_contact_collider_object(i))
			assert(side >= 0)
			counts[side] += 1
			sums[side] += st.get_contact_local_position(i)
		# For an initially vertical impact, inverse effective mass is
		# 1/m + (r cross up) dot I^-1 (r cross up). Evaluate at the
		# centroid of the points actually reported for each slab.
		for side in 2:
			if counts[side] > 0:
				var arm: Vector3 = sums[side] / counts[side] - st.transform.origin
				var axis := arm.cross(Vector3.UP)
				var inverse_mass := st.inverse_mass + axis.dot(st.inverse_inertia_tensor * axis)
				energies[side] = 0.5 * incoming.y * incoming.y / inverse_mass
		print("PAIR ", JSON.stringify([tick, counts, energies]))
		quit()
		return
	quit(1)
