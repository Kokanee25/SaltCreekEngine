extends CompositorEffect
## Occidental daylight experiment. All GPU state belongs to the render thread.
## Godot integration: https://docs.godotengine.org/en/stable/tutorials/rendering/compositor.html
## https://docs.godotengine.org/en/stable/classes/class_compositoreffect.html
const PROBES := 26 * 20 * 44
const GRID := Vector3i(130,100,220)
var rd: RenderingDevice
var sources: Array[String] = []
var shaders: Array[RID] = []
var pipelines: Array[RID] = []
var field: RID
var grid: RID
var nearest: RID
var params: PackedByteArray
var passes := 1
var done := 0
var frames := 0
var error := ""
var reading := {}
var upload := PackedByteArray()

func _init() -> void:
	effect_callback_type = EFFECT_CALLBACK_TYPE_POST_OPAQUE
	needs_normal_roughness = true
	access_resolved_color = true
	access_resolved_depth = true

func prepare(path: String, building: Node3D, camera: Camera3D, size: Vector2i) -> Dictionary:
	for file in ["trace.glsl","resolve.glsl"]:
		sources.append(FileAccess.get_file_as_string(path.path_join(file)))
	var then := Time.get_ticks_usec()
	var cells := PackedInt32Array()
	cells.resize(GRID.x*GRID.y*GRID.z)
	var skipped := 0
	var painted := 0
	for m in building.get_members():
		if m.broken or m.kind == &"glass":
			skipped += 1
			continue
		var bounds: AABB = m.transform * AABB(-m.size*0.5,m.size)
		var lo := Vector3i((bounds.position*10.0+Vector3.ONE*0.0001).floor()).clamp(Vector3i.ZERO,GRID)
		var hi := Vector3i((bounds.end*10.0-Vector3.ONE*0.0001).ceil()).clamp(Vector3i.ZERO,GRID)
		var pigment := 1
		match String(m.wood):
			"floor": pigment = 2
			"dark_trim","iron": pigment = 3
			"stone": pigment = 4
			"saloon_red","painted_rust": pigment = 5
		for z in range(lo.z,hi.z):
			for y in range(lo.y,hi.y):
				var row := GRID.x*(y+GRID.y*z)
				for x in range(lo.x,hi.x):
					if cells[row+x] == 0:
						painted += 1
					cells[row+x] = pigment
	upload = cells.to_byte_array()
	var view := building.global_transform.affine_inverse()*camera.global_transform
	var k := tan(deg_to_rad(camera.fov)*0.5)
	var data := PackedFloat32Array()
	for column in [view.basis.x,view.basis.y,view.basis.z,view.origin]:
		data.append_array([column.x,column.y,column.z,0.0])
	data[15] = 1.0
	data.append_array([k*float(size.x)/size.y,k,camera.near,camera.far])
	params = data.to_byte_array()
	return {"skipped":skipped,"solid_cells":painted,"stamp_ms":(Time.get_ticks_usec()-then)*0.001,
		"buffer_bytes":upload.size()+PROBES*48,"probes":PROBES}

func _setup() -> void:
	rd = RenderingServer.get_rendering_device()
	for source in sources:
		var code := RDShaderSource.new()
		code.source_compute = source
		var spirv := rd.shader_compile_spirv_from_source(code)
		if not spirv.compile_error_compute.is_empty():
			error = spirv.compile_error_compute
			push_error(error)
			return
		var shader := rd.shader_create_from_spirv(spirv)
		shaders.append(shader)
		pipelines.append(rd.compute_pipeline_create(shader))
	grid = rd.storage_buffer_create(upload.size(),upload)
	field = rd.storage_buffer_create(PROBES*48)
	nearest = rd.sampler_create(RDSamplerState.new())
	upload.clear()

func _uniform(slot: int, type: int, resource: RID) -> RDUniform:
	var u := RDUniform.new()
	u.binding = slot
	u.uniform_type = type
	if type == RenderingDevice.UNIFORM_TYPE_SAMPLER_WITH_TEXTURE:
		u.add_id(nearest)
	u.add_id(resource)
	return u

func _dispatch(index: int, items: Array[RDUniform], data: PackedByteArray, dims: Vector3i) -> void:
	var bindings := UniformSetCacheRD.get_cache(shaders[index],0,items)
	var list := rd.compute_list_begin()
	rd.compute_list_bind_compute_pipeline(list,pipelines[index])
	rd.compute_list_bind_uniform_set(list,bindings,0)
	rd.compute_list_set_push_constant(list,data,data.size())
	rd.compute_list_dispatch(list,dims.x,dims.y,dims.z)
	rd.compute_list_end()

func _render_callback(_stage: int, render_data: RenderData) -> void:
	if not error.is_empty():
		return
	if not rd:
		_setup()
		if not error.is_empty():
			return
	var buffers := render_data.get_render_scene_buffers() as RenderSceneBuffersRD
	var size := buffers.get_internal_size()
	if size == Vector2i.ZERO:
		return
	if done < passes:
		_dispatch(0,[_uniform(0,RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER,grid),
			_uniform(1,RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER,field)],
			PackedInt32Array([done,passes]).to_byte_array(),Vector3i(26,20,44))
		done += 1
	if done == passes:
		_dispatch(1,[_uniform(0,RenderingDevice.UNIFORM_TYPE_IMAGE,buffers.get_color_layer(0)),
			_uniform(1,RenderingDevice.UNIFORM_TYPE_SAMPLER_WITH_TEXTURE,buffers.get_depth_layer(0)),
			_uniform(2,RenderingDevice.UNIFORM_TYPE_SAMPLER_WITH_TEXTURE,buffers.get_texture("forward_clustered","normal_roughness")),
			_uniform(3,RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER,field)],params,
			Vector3i(ceili(size.x/8.0),ceili(size.y/8.0),1))
		frames += 1

func read_field() -> void:
	if not field.is_valid():
		return
	var data := rd.buffer_get_data(field).to_float32_array()
	var count := 0
	var sky := 0.0
	var bounce := 0.0
	var patch := 0.0
	var samples := 0
	for i in PROBES:
		var j := i*12
		if data[j+3] < 0.99:
			continue
		count += 1
		sky += data[j+7]
		bounce += data[j+5]
		var z := floori(i/520.0)
		var y := floori(i/26.0)%20
		if i%26 in [21,22,23] and y in [4,5,6] and z in [11,12,13]:
			patch += data[j+7]
			samples += 1
	reading = {"valid":count,"sky_fraction":sky/maxi(count,1),"green_bounce":bounce/maxi(count,1),
		"patch_sky":patch/maxi(samples,1),"patch_count":samples,"applied_frames":frames}

func release() -> void:
	if rd:
		for rid in [grid,field,nearest]+shaders:
			if rid.is_valid():
				rd.free_rid(rid)
