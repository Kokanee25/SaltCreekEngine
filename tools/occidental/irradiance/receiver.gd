extends RefCounted
## Bind the directional daylight field to the same seven surfaces in the
## game and reflected view. Keep Counter 01's materials for the control.
const LEVELS := {
	"before":Vector3.ZERO, "reset":Vector3.ZERO, "zero":Vector3.ZERO,
	"sky":Vector3(3.4,0.,1.), "bounce":Vector3(0.,5.,1.),
	"open":Vector3(3.4,5.,0.), "after":Vector3(3.4,5.,1.),
	"low":Vector3(2.,3.2,1.), "high":Vector3(4.8,6.8,1.)
}
const SURFACE := """
shader_type spatial;
uniform sampler2D grain : source_color, filter_linear_mipmap_anisotropic;
uniform vec4 tint : source_color;
uniform float rough;
uniform float spec;

void fragment(){
    ALBEDO=texture(grain,UV).rgb*tint.rgb;
    ROUGHNESS=rough;
    SPECULAR=spec;
    EMISSION=ALBEDO*incoming_diffuse;
}
"""
# Scene-specific coefficients from calibration/fit.py. Preserve the old control.
const FIT := {"Wood":Vector3(.5905,1.0786,1.),"Paper":Vector3(1.9676,2.5802,1.)}
var calibrated := OS.get_environment("OCC_CALIBRATED")=="1"
var field
var texture := Texture2DRD.new()
var receivers := []
var source := ""
var room: Transform3D
var fixture: Transform3D

func prepare(h,deck,folder: String) -> bool:
	h.report.method = "calibration-v1" if calibrated else "irradiance-v1"
	source = FileAccess.get_file_as_string(folder.path_join("light.gdshaderinc"))
	var path := OS.get_environment("OCC_DAYLIGHT")
	var script := GDScript.new()
	script.source_code = FileAccess.get_file_as_string(path.path_join("field.gd"))
	if script.reload()!=OK:
		return false
	field = script.new()
	field.material_field = true
	field.moving = true
	field.passes = 4 if h.quick else 8
	room = h.b.global_transform.affine_inverse()
	fixture = deck.global_transform.affine_inverse()
	var t := Time.get_ticks_usec()
	h.report.initial = field.prepare(path,h.b,h.cam,h.vp.size)
	var live := Compositor.new()
	live.compositor_effects = [field]
	h.cam.compositor = live
	for i in 40:
		await RenderingServer.frame_post_draw
		if field.error!="":
			push_error(field.error)
			return false
		if field.done==field.passes:
			break
	if not field.atlas.is_valid() or field.done!=field.passes:
		push_error("No irradiance atlas")
		return false
	texture.texture_rd_rid = field.atlas
	h.report.initial["ready_ms"] = (Time.get_ticks_usec()-t)/1000.
	h.report.initial["atlas_bytes"] = 26*3520*8
	h.report.initial["rays"] = field.passes*64
	print("OCC irradiance ",h.report.initial)
	if not register(deck.slab,null,deck.mat,"Wood"):
		return false
	for p in deck.mirror.pairs:
		if not register(p[0],p[1],p[0].get_active_material(0),String(p[0].name)):
			return false
	if receivers.size()!=7:
		return false
	apply_mode("zero")
	await h._draw(5)
	apply_mode("before")
	# Allow Western's deferred batching to settle before the first control.
	await h._draw(100)
	print("OCC receivers ",receivers.size())
	return true

func register(obj,echo,old,kind: String) -> bool:
	var s := Shader.new()
	var src := ""
	var m := ShaderMaterial.new()
	var replace := ""
	var code := ""
	if kind in ["Paper","Cork"]:
		if not old is StandardMaterial3D or not old.albedo_texture:
			push_error("Expected textured material for "+kind)
			return false
		src = SURFACE
	else:
		src = old.shader.code
		if kind=="Wood":
			replace = "EMISSION=wood*flux*3.05+light*sheen*1.4;"
			code = replace+"\n    EMISSION+=ALBEDO*incoming_diffuse;"
		elif kind in ["Pour","Rye"]:
			replace = "vec3 flux=incident*response;"
			code = replace+"\n    flux+=incoming_diffuse*.40;"
		else:
			replace = "EMISSION=(base*body*(1.-f)+spec)/alpha;"
			code = replace+"\n        EMISSION+=incoming_diffuse*tint*(.018+.08*shape);"
		if src.count(replace)!=1:
			push_error("Unrecognized Counter 01 shader for "+kind)
			return false
		src = src.replace(replace,code)
	var wood := "1." if kind=="Wood" else "0."
	var body := "void fragment(){\n    vec3 incoming_diffuse=irradiance((INV_VIEW_MATRIX*vec4(VERTEX,1.)).xyz,mat3(INV_VIEW_MATRIX)*NORMAL,"+wood+");"
	if src.count("void fragment(){")!=1:
		return false
	s.code = src.replace("void fragment(){",source+"\n"+body)
	if s.get_shader_uniform_list().is_empty():
		return false
	m.shader = s
	m.render_priority = old.render_priority
	if kind in ["Paper","Cork"]:
		m.set_shader_parameter("grain",old.albedo_texture)
		m.set_shader_parameter("tint",old.albedo_color)
		m.set_shader_parameter("spec",old.metallic_specular)
		m.set_shader_parameter("rough",old.roughness)
	else:
		for param in old.shader.get_shader_uniform_list():
			m.set_shader_parameter(param.name,old.get_shader_parameter(param.name))
	m.set_shader_parameter("daylight_grid",texture)
	m.set_shader_parameter("building_from_world",room)
	m.set_shader_parameter("counter_from_world",fixture)
	receivers.append([obj,echo,old,m,kind])
	return true

func modes(key: String,quick: bool) -> Array:
	var all := ["before","after"]
	if calibrated:
		if key in ["pair","window"]:
			all.append_array(["sky","bounce","reset"])
		return all
	if key in ["pair","window"]:
		all.append_array(["zero","sky","bounce","open","reset"])
		if quick:
			all.append_array(["low","high"])
	return all

func weights_for(kind: String,mode: String) -> Vector3:
	if not calibrated:
		return LEVELS[mode]
	if mode in ["before","reset"] or not FIT.has(kind):
		return LEVELS["after"]
	var w: Vector3 = FIT[kind]
	if mode=="sky":
		w.y = 0.
	elif mode=="bounce":
		w.x = 0.
	return w

func apply_mode(mode: String) -> void:
	var changed := calibrated or mode not in ["before","reset"]
	for r in receivers:
		r[3].set_shader_parameter("daylight_weights",weights_for(r[4],mode))
		var current = r[3] if changed else r[2]
		r[0].material_override = current
		if r[1]:
			r[1].material_override = current

func record(row: Dictionary) -> void:
	var count := 0
	var weights: Vector3 = receivers[0][3].get_shader_parameter("daylight_weights")
	var settings := {}
	for r in receivers:
		var active = r[0].get_active_material(0)
		var w: Vector3 = r[3].get_shader_parameter("daylight_weights")
		settings[r[4]] = [w.x,w.y,w.z]
		if (active!=r[2] and active!=r[3]) or (r[1] and r[1].get_active_material(0)!=active) or w!=weights_for(r[4],row.mode):
			count = -1
			break
		if active==r[3]:
			count += 1
	row["receivers"] = count
	row["weights"] = [weights.x,weights.y,weights.z]
	if calibrated:
		row["settings"] = settings
	row["field_frame"] = field.frames
	row["generation"] = field.generation

func finish(h) -> void:
	calibrated = false
	apply_mode("before")
	RenderingServer.call_on_render_thread(field.read_field)
	await h._draw(3)
	h.report["field"] = field.reading
	h.cam.compositor = null
	for r in receivers:
		r[3].set_shader_parameter("daylight_grid",null)
	await h._draw(3)
	texture.texture_rd_rid = RID()
	await h._draw(2)
	RenderingServer.call_on_render_thread(field.release)
	await h._draw(2)
	FileAccess.open(h.out.path_join("metrics.json"),FileAccess.WRITE).store_string(JSON.stringify(h.report,"  "))
