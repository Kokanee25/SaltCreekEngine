extends SceneTree
var audio_cache := []
func prime() -> void:
	for key in ["crack","boom","sub","roll"]:
		audio_cache.append(load("res://assets/audio/blast/s1/"+key+".wav"))
func _initialize() -> void:
	run.call_deferred()
func run() -> void:
	if OS.get_environment("WORKER")=="1":
		var id := WorkerThreadPool.add_task(prime,true)
		WorkerThreadPool.wait_for_task_completion(id)
	else:
		prime()
	print("AUDIT primed ",audio_cache.size()," nulls ",audio_cache.count(null))
	for i in 25:
		await process_frame
	quit()
