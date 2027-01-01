extends RefCounted
## Fixed Western 9079 study. Only in-memory parameters in the isolated player
## are changed. Batch materials can be shared beyond the camera frustum.

func materials(h) -> Dictionary:
	var seen := {}
	var batches := []
	var oak: ShaderMaterial
	var counts := {"timber":0,"furniture":0,"iron":0}
	var to_local: Transform3D = h.b.global_transform.affine_inverse()
	var room := AABB(Vector3(-.5,0,-.5),Vector3(14,7,16))
	for obj in h.valley.find_children("*","GeometryInstance3D",true,false):
		if not obj.is_visible_in_tree():
			continue
		var mesh: Mesh
		if obj is MeshInstance3D:
			mesh = obj.mesh
		elif obj is MultiMeshInstance3D and obj.multimesh:
			mesh = obj.multimesh.mesh
		if not mesh or not room.intersects(to_local*obj.global_transform*obj.get_aabb()):
			continue
		for i in mesh.get_surface_count():
			var m: Material = obj.material_override
			if not m:
				m = obj.get_active_material(i) if obj is MeshInstance3D else mesh.surface_get_material(i)
			if not m or (seen.has(m) and m.resource_name not in ["mid_wood","dark_wood"]):
				continue
			seen[m] = true
			if m is ShaderMaterial and m.shader and m.shader.resource_path.ends_with("/scan_wood.gdshader"):
				var chair: bool = m.get_shader_parameter("furniture")==1.0
				var floorboard: bool = m.get_shader_parameter("traffic")==1.0
				var finished: bool = m.get_shader_parameter("varnish")!=null and m.get_shader_parameter("varnish")>0.0
				if not h.b.is_ancestor_of(obj) and not chair:
					continue
				if chair and m.resource_name.begins_with("lib_furniture_oak/"):
					oak = m
				counts["furniture" if chair else "timber"] += 1
				_wood(h,m,chair,floorboard,finished)
			elif m is ShaderMaterial and m.resource_name in ["mid_wood","dark_wood"] and mesh.get_surface_count()==1:
				batches.append([obj,m.resource_name])
			elif m is StandardMaterial3D and m.resource_name=="pbr_box_stove":
				counts.iron += 1
				h._edit(m,"albedo_color",Color(.68,.67,.65))
				h._edit(m,"roughness",.72)
				h._edit(m,"metallic",.72)
				h._edit(m,"metallic_specular",.48)
				h._edit(m,"normal_scale",1.35)
	if oak and oak.get_shader_parameter("albedo_a") and oak.get_shader_parameter("rough_a"):
		var shader := Shader.new()
		var folder := OS.get_environment("OCC_DAYLIGHT")
		shader.code = FileAccess.get_file_as_string(folder.path_join("oak.gdshader"))
		for batch in batches:
			var surface := ShaderMaterial.new()
			surface.shader = shader
			surface.set_shader_parameter("oak",oak.get_shader_parameter("albedo_a"))
			surface.set_shader_parameter("finish",oak.get_shader_parameter("rough_a"))
			if batch[1]=="dark_wood":
				surface.set_shader_parameter("stain",Vector3(.051,.021,.010))
			h._edit(batch[0],"material_override",surface)
		counts["oak_batches"] = batches.size()
	return counts

func _wood(h, m: ShaderMaterial, furniture: bool, floorboard: bool, finished: bool) -> void:
	# Mix towards the scan's own coarse colour. Preserve board-to-board
	# variation and reduce normal contrast separately from pigment.
	var values := {
		"grain_contrast":.32 if furniture else (.62 if floorboard else .49),
		"normal_strength":.36 if furniture else .46,
		"roughness_add":-.15 if finished else -.05,
		"rough_min":.29 if finished else .47,
		"specular_wood":.42,
	}
	if furniture:
		values["varnish_dark"] = .56
		values["pores"] = .38
		values["ray_fleck"] = .28
		values["use_wear"] = .38
	var tint := Vector3(.67,.72,.80) if furniture else Vector3(.86,.90,.96)
	if floorboard:
		tint = Vector3(.85,.89,.92)
	for key in ["tint_new","tint_mid","tint_old"]:
		var original = m.get_shader_parameter(key)
		if original is Color:
			values[key] = original*Color(tint.x,tint.y,tint.z)
		elif original is Vector3:
			values[key] = original*tint
	for key in values:
		h._edit(m,"shader_parameter/"+key,values[key])

func lighting(h) -> Dictionary:
	var env: Environment = h.env
	h._edit(env, "ssao_enabled", true)
	h._edit(env, "ssao_radius", 0.55)
	h._edit(env, "ssao_intensity", 3.3)
	h._edit(env, "ssao_light_affect", 0.75)
	h._edit(env, "ssil_enabled", true)
	h._edit(env, "ssil_radius", 2.1)
	h._edit(env, "ssil_intensity", 1.65)
	h._edit(env, "ssr_enabled", true)
	h._edit(env, "ssr_max_steps", 72)
	h._edit(env, "ssr_depth_tolerance", 0.14)
	for z in h.rl._rooms[h.b].zones:
		if is_instance_valid(z.probe):
			h._edit(z.probe,"ambient_color_energy",z.probe.ambient_color_energy*.66)
	var windows := 0
	for n in h.valley.find_children("*","Light3D",true,false):
		if not n.is_visible_in_tree() or n.global_position.distance_to(h.cam.global_position)>19.0:
			continue
		var label := String(n.name)
		if label.begins_with("DayBounce") or label.begins_with("Bounce"):
			h._edit(n,"light_energy",n.light_energy*.67)
		elif n is SpotLight3D and label.begins_with("Opening"):
			var p: Vector3 = h.b.to_local(n.global_position)
			if p.y>4.0 or p.z>12.0 or p.x<0.5:
				continue
			windows += 1
			var side := p.x>12.0
			h._edit(n,"light_color",Color(.79,.89,1.) if side else Color(1.,.92,.82))
			h._edit(n,"light_energy",n.light_energy*(2.0 if side else 1.05))
			h._edit(n,"light_size",.56)
			h._edit(n,"shadow_blur",2.5)
			if side:
				h._edit(n,"spot_range",9.5)
				h._edit(n,"spot_angle",54.)
				h._edit(n,"spot_attenuation",1.55)
				h._edit(n,"global_transform",n.global_transform.looking_at(h.b.to_global(Vector3(7.,1.35,p.z+1.8))))
	return {"windows":windows}
