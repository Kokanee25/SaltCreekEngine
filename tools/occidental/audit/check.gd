extends SceneTree
## Read-only checks of the production shaders. All textures are synthetic.
## An optional raw 130x100x220 material grid exercises the real probe trace.
var rd: RenderingDevice
var resources: Array[RID] = []
var path: String
var failed := false
const N := 26*20*44
const GRID := 130*100*220
var shaders := {}

func own(id: RID) -> RID:
	assert(id.is_valid())
	resources.append(id)
	return id

func pipeline(file: String, flag: String) -> RID:
	var src := RDShaderSource.new()
	var code := FileAccess.get_file_as_string(path.path_join(file+".glsl"))
	src.source_compute = code.replace("#version 450","#version 450\n#define "+flag+" 1")
	var spirv := rd.shader_compile_spirv_from_source(src)
	assert(spirv.compile_error_compute.is_empty(),spirv.compile_error_compute)
	var shader := own(rd.shader_create_from_spirv(spirv))
	var pipe := own(rd.compute_pipeline_create(shader))
	shaders[pipe] = shader
	return pipe

func storage(size: int, bytes := PackedByteArray()) -> RID:
	return own(rd.storage_buffer_create(size,bytes))

func texture(format: int, data: PackedByteArray) -> RID:
	var fmt := RDTextureFormat.new()
	fmt.width = 8
	fmt.height = 8
	fmt.format = format
	fmt.usage_bits = RenderingDevice.TEXTURE_USAGE_SAMPLING_BIT | RenderingDevice.TEXTURE_USAGE_CAN_COPY_FROM_BIT | RenderingDevice.TEXTURE_USAGE_CAN_UPDATE_BIT
	if format==RenderingDevice.DATA_FORMAT_R16G16B16A16_SFLOAT:
		fmt.usage_bits |= RenderingDevice.TEXTURE_USAGE_STORAGE_BIT
	return own(rd.texture_create(fmt,RDTextureView.new(),[data]))

func compute(pipe: RID, inputs: Array, push: PackedByteArray, groups := Vector3i.ONE) -> void:
	var bindings: Array[RDUniform] = []
	for value in inputs:
		var u := RDUniform.new()
		u.binding = bindings.size()
		if value is Array:
			u.uniform_type = RenderingDevice.UNIFORM_TYPE_IMAGE if value.size()==1 else RenderingDevice.UNIFORM_TYPE_SAMPLER_WITH_TEXTURE
			for id in value:
				u.add_id(id)
		else:
			u.uniform_type = RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER
			u.add_id(value)
		bindings.append(u)
	var binding := rd.uniform_set_create(bindings,shaders[pipe],0)
	var list := rd.compute_list_begin()
	rd.compute_list_bind_compute_pipeline(list,pipe)
	rd.compute_list_bind_uniform_set(list,binding,0)
	rd.compute_list_set_push_constant(list,push,push.size())
	rd.compute_list_dispatch(list,groups.x,groups.y,groups.z)
	rd.compute_list_end()
	rd.submit()
	rd.sync()
	rd.free_rid(binding)

func expect(ok: bool, msg: String) -> void:
	if not ok:
		push_error(msg)
		failed = true

func probe_check(grid: PackedByteArray) -> void:
	var pipe := pipeline("trace","SUN_RETURN")
	var probes := storage(N*48)
	var inputs := [storage(GRID*4,grid),probes,storage(N*16),storage(N*96)]
	var valid := 0
	var empty_frames := 0
	for i in N:
		var cell := (i%26)*5+2+130*((int(i/26.)%20)*5+2+100*(int(i/520.)*5+2))
		if grid.decode_u32(4*cell)==0:
			valid+=1
	for step in 8:
		var push := PackedInt32Array([step,8,0,0,0,0,0,1,130,100,220,0]).to_byte_array()
		push.append_array(PackedFloat32Array([0,1,0,0,1,1,1,0]).to_byte_array())
		compute(pipe,inputs,push,Vector3i(26,20,44))
		var bytes := rd.buffer_get_data(probes)
		var accepted := 0
		var partial := 0
		for i in N:
			var weight := bytes.decode_float(i*48+12)
			if weight>=.99:
				accepted+=1
			elif weight>0:
				partial+=1
		print("AUDIT batch ",step+1," accepted ",accepted," partial ",partial," available ",valid)
		expect(partial+accepted==valid,"invalid trace weight")
		if accepted==0 and valid>0:
			empty_frames += 1
	expect(empty_frames==0,"no sky probes accepted for %d batches"%empty_frames)

func wall_check() -> void:
	# A single receiver at (1,1.09,1.25), normal +Y. Probes on the far
	# side of x=[1.1,1.2) are bright. Direct and traced sun are zero.
	var pipe := pipeline("resolve","SUN_RETURN")
	var sampler_id := own(rd.sampler_create(RDSamplerState.new()))
	var color := PackedByteArray()
	color.resize(64*8)
	var depth := PackedFloat32Array()
	var normal := PackedFloat32Array()
	for i in 64:
		for c in 4:
			color.encode_half(8*i+2*c,.1 if c<3 else 1.)
		depth.append(1./11.)
		normal.append_array([.5,1.,.5,1.])
	var image := texture(RenderingDevice.DATA_FORMAT_R16G16B16A16_SFLOAT,color)
	var z := texture(RenderingDevice.DATA_FORMAT_R32_SFLOAT,depth.to_byte_array())
	var n := texture(RenderingDevice.DATA_FORMAT_R32G32B32A32_SFLOAT,normal.to_byte_array())
	var data := PackedByteArray()
	data.resize(N*48)
	var cells := PackedByteArray()
	cells.resize(4*GRID)
	var field := storage(N*48)
	var grid := storage(cells.size(),cells)
	var zeros := PackedByteArray()
	zeros.resize(N*96)
	var inputs := [[image],[sampler_id,z],[sampler_id,n],field,storage(N*96,zeros),storage(64,zeros.slice(0,64)),grid]
	var push := PackedFloat32Array([1,0,0,0,0,1,0,0,0,0,1,0,.875,1.215,2.25,1,1,1,.1,10,1,4,1,0]).to_byte_array()
	var reds := []
	for case in ["dark","open","wall","partial"]:
		if case=="wall":
			for k in 220:
				for j in 100:
					cells.encode_u32(4*(11+130*(j+100*k)),1)
			rd.buffer_update(grid,0,cells.size(),cells)
		for i in N:
			data.encode_float(i*48,0. if case=="dark" or i%26<2 else .2)
			data.encode_float(i*48+12,.875 if case=="partial" else 1.)
		rd.buffer_update(field,0,data.size(),data)
		rd.texture_update(image,0,color)
		push.encode_float(88,8./7. if case=="partial" else 1.)
		compute(pipe,inputs,push)
		var red := rd.texture_get_data(image,0).decode_half(8*36)
		reds.append(red)
		print("AUDIT ",case," red ",red)
	expect(reds[1]>reds[0]+.01,"unlit control")
	expect(reds[2]<reds[0]+.001,"sky contribution crossed the closed wall")

func history_check() -> void:
	var pipe := pipeline("temporal","ADAPTIVE")
	var history := PackedFloat32Array([0,0,-2,1,0,0,1,0,0,0,0,0,.4,0,0,8]).to_byte_array()
	var path_bits := PackedByteArray()
	path_bits.resize(128)
	path_bits[0] = 1
	var inputs := [storage(64),storage(64,history),storage(64),storage(128,path_bits),storage(128),storage(128)]
	for test in [[.0,2],[.010,2],[.020,2],[.010,1]]:
		var current := PackedFloat32Array([0,0,-2.-test[0],1,0,0,1,0,0,0,0,0,0,0,0,0]).to_byte_array()
		path_bits[0] = test[1]
		rd.buffer_update(inputs[0],0,64,current)
		rd.buffer_update(inputs[5],0,128,path_bits)
		var push := PackedFloat32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1,1,1,.1,10]).to_byte_array()
		push.append_array(PackedInt32Array([1,1,2,2]).to_byte_array())
		compute(pipe,inputs,push)
		push.encode_s32(92,0)
		compute(pipe,inputs,push)
		var red := rd.buffer_get_data(inputs[2]).decode_float(48)
		print("AUDIT plane shift ",test[0]," overlap ",test[1]==1," retained red ",red)
		if test[0]>0:
			expect(red<.001,"retained the old receiver after a surface swap")
		else:
			expect(red>.3,"static history missing")

func _initialize() -> void:
	run.call_deferred()

func run() -> void:
	var args := OS.get_cmdline_user_args()
	if args.is_empty():
		push_error("Specify the daylight shader directory.")
		quit(2)
		return
	path = args[0]
	rd = RenderingServer.create_local_rendering_device()
	if rd==null:
		quit(2)
		return
	var grid := PackedByteArray()
	if args.size()>1:
		grid = FileAccess.get_file_as_bytes(args[1])
	else:
		grid.resize(4*GRID)
	if grid.size()!=4*GRID:
		push_error("Expected a 130 x 100 x 220 uint32 grid.")
		rd.free()
		quit(2)
		return
	probe_check(grid)
	wall_check()
	history_check()
	resources.reverse()
	for resource in resources:
		rd.free_rid(resource)
	rd.free()
	print("AUDIT completed, unresolved findings: ",failed)
	quit(1 if failed else 0)
