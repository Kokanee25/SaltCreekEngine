	if b.get_members().size()!=7098 or not cam:
		finish("wrong saloon")
		return
	var shot_api = script_at("../sun/study.gd").new()
	var original = script_at("../daylight/field.gd")
	var profile = GDScript.new()
	profile.source_code = FileAccess.get_file_as_string(out.path_join("timed.txt"))
	if profile.reload()!=OK:
		finish("instrumentation")
		return
	var prior
	for state in 3:
		await physics_frame
		if state>0 and not shot_api.shot(self,state==1):
			finish("bad shot")
			return
		var ref = prepare(original)
		for i in 10:
			var target = original if i%2==0 else profile
			var then := Time.get_ticks_usec()
			var sample = prepare(target)
			var elapsed := Time.get_ticks_usec()-then
			if ref.error!="" or ref.upload!=sample.upload or ref.bin_data!=sample.bin_data or ref.solid_data!=sample.solid_data or sample.error!="":
				finish("mismatched result")
				return
			print("TIMED ",JSON.stringify([state,i,elapsed,sample.counts if i%2 else {}]))
			sample = null
		var n := 0
		if prior:
			for j in ref.upload.size()/4:
				if ref.upload[4*j]!=prior.upload[4*j]:
					n+=1
		print("DATA ",JSON.stringify([state,ref.geometry.size(),ref.upload.size(),ref.bin_data.size()*4,ref.solid_data.size()*4,n]))
		FileAccess.open(out.path_join("grid%d.bin"%state),FileAccess.WRITE).store_buffer(ref.upload)
		FileAccess.open(out.path_join("solids%d.bin"%state),FileAccess.WRITE).store_buffer(ref.solid_data.to_byte_array())
		prior = ref
		for j in 11:
			await physics_frame
	paused = true
	main.queue_free()
	for j in 16:
		await process_frame
	finish()

func prepare(program):
	var f = program.new()
	f.gate=true
	f.moving=true
	f.passes=8
	f.gather=true
	f.temporal=true
	f.adaptive=true
	f.mode=4
	var params := PackedByteArray()
	params.resize(32)
	f.sun_params=params
	f.prepare(base.path_join("../daylight").simplify_path(),b,cam,vp.size)
	f.dirty.resize(128)
	return f
