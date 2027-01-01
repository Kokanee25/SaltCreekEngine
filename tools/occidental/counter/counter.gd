extends Node3D
## Place alongside an active Camera3D in a furnished room. Keep the rig
## upright at unit scale, with its origin on the finish under the bottle.
var deck
var probe

func _ready() -> void:
	var here: String = get_script().resource_path.get_base_dir()
	await get_tree().process_frame
	var cam := get_viewport().get_camera_3d()
	if not cam:
		push_error("Counter needs an active Camera3D")
		return
	probe = load(here.path_join("optics.gd")).new()
	add_child(probe)
	var item := get_node("Barware") as Node3D
	if not await probe.measure(item):
		push_error("Could not capture room")
		return
	probe.bind_pair(item,here)
	probe.select(true,true,true,true)
	deck = load(here.path_join("deck.gd")).new()
	add_child(deck)
	if not deck.prepare(here,item,cam,probe,Vector2i(640,360)):
		push_error("Could not build the bar top")
		return
	deck.show_finish(true,true,true,true)
