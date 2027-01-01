extends SceneTree
## No game files or Vulkan device required. Substitute only the final GPU upload.
class TestField extends "field.gd":
	var received := PackedInt32Array()
	func _patch(_lo: Vector3i, _end: Vector3i, bytes: PackedByteArray) -> void:
		received = bytes.to_int32_array()

class Timber extends Node:
	var member_id: StringName
	var broken := false
	var kind := &"board"
	var wood := &"floor"
	var size := Vector3(.2,.1,.1)
	var transform := Transform3D(Basis.IDENTITY,Vector3(.1,.05,.05))
	func _init(id: StringName) -> void:
		member_id = id

class Building extends Node3D:
	func get_members() -> Array:
		return get_children()

func _initialize() -> void:
	_run.call_deferred()

func _run() -> void:
	var field := TestField.new()
	field.moving = true
	var building := Building.new()
	var camera := Camera3D.new()
	root.add_child(building)
	root.add_child(camera)
	var stud := Timber.new(&"stud")
	stud.size.x = .1
	stud.transform.origin.x = .05
	building.add_child(stud)
	var board := Timber.new(&"siding")
	board.wood = &"saloon_red"
	building.add_child(board)
	field.prepare(get_script().resource_path.get_base_dir(),building,camera,Vector2i(16,9))
	if field.upload.decode_u32(0)!=5 or field.upload.decode_u32(4)!=5:
		push_error("Siding must cover both cells at the start")
		quit(1)
		return
	# Replace both nodes and reverse their order, retaining the member IDs.
	stud.free()
	board.free()
	board = Timber.new(&"siding")
	board.wood = &"saloon_red"
	building.add_child(board)
	stud = Timber.new(&"stud")
	stud.size.x = .1
	stud.transform.origin.x = .05
	building.add_child(stud)
	if not field.damage(building).is_empty():
		push_error("Node replacement alone must not change occupancy")
		quit(1)
		return
	board.broken = true
	var info := field.damage(building)
	await process_frame
	if info.get("bytes",0)!=8 or field.received!=PackedInt32Array([2,0]):
		push_error("Repaint must restore the stud and clear only the exposed cell")
		quit(1)
		return
	if not field.damage(building).is_empty():
		push_error("The same release was applied twice")
		quit(1)
		return
	print("PASS replacement, overlapping timber and repeat notification")
	quit()
