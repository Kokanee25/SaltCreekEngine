extends SceneTree

const Observer = preload("res://observer.gd")
const Grid = Observer.PeopleGrid
const WARMUP := 96
const SAMPLES := 720
var checks := 0
var gained := 0
var lost := 0


func _initialize() -> void:
	call_deferred("benchmark")


func populate(size: int) -> void:
	Grid.lit.resize(size)
	Grid.speed.resize(size)
	Grid.low.resize(size)
	Grid.reach.resize(size)
	Grid.point_at.resize(size)
	Grid.point_n.resize(size)
	Grid.points.resize(3 * size)
	Grid.ids.resize(size)
	Grid.positions.resize(size)
	for i in size:
		var person := Node3D.new()
		root.add_child(person)
		Grid.people.append(person)
		Grid.point_at[i] = 3 * i
		Grid.point_n[i] = 3
		Grid.speed[i] = (i % 5) * 0.9
		Grid.low[i] = int(i % 9 == 0)
		Grid.reach[i] = 12.0 if i % 4 == 0 else 62.0


func place(step: int) -> void:
	for i in Grid.people.size():
		var pos := Vector3((i % 8) * 1.4, 0, (i / 8) * 1.3 + sin(step * 0.09 + i) * 0.3)
		Grid.people[i].global_position = pos
		Grid.lit[i] = pos + Vector3.UP * 1.3
		for j in 3:
			Grid.points[3 * i + j] = pos + Vector3.UP * (1.65 - j * 0.35)


func sweep(group: Array, batch: bool, step: int, first: int, work: Array, cadence: int) -> int:
	var start := Time.get_ticks_usec()
	if batch:
		for i in Grid.people.size():
			Grid.ids[i] = Grid.people[i].get_instance_id()
			Grid.positions[i] = Grid.people[i].global_position
	for j in work.size():
		group[first + j].run(batch, step, first + j, work[j], cadence)
	return Time.get_ticks_usec() - start


func report(times: Array, count: int) -> String:
	times.sort()
	return "%.3f / %.3f" % [(times[count / 2 - 1] + times[count / 2]) / 2000.0, times[ceili(count * 0.95) - 1] / 1000.0]


func trial(size: int, validate: bool) -> bool:
	var control := []
	var batch := []
	for i in size:
		control.append(Observer.new())
		batch.append(Observer.new())
	var times := [[], []]
	var active := size / 6
	var frames := WARMUP + SAMPLES
	for frame in frames:
		var first := (frame * active) % size
		var step := frame / 6
		var cadence := 3 if step % 24 >= 16 else 1
		place(frame)
		var work := []
		for observer in range(first, first + active):
			var candidates := PackedInt32Array()
			for i in size:
				if i != observer and (step + 1 + i) % cadence == 0:
					candidates.append(i)
			work.append(candidates)
		for turn in 2:
			var arm := (turn + frame) % 2
			var us := sweep(batch if arm else control, arm == 1, step, first, work, cadence)
			if not validate and frame >= WARMUP:
				times[arm].append(us)
		if validate:
			for i in range(first, first + active):
				if not control[i].verify(batch[i], step, i):
					return false
				checks += size
				for event in control[i].events:
					if event > 0:
						gained += 1
					else:
						lost += 1
	if not validate:
		print(size, " people, ", active, " looks/sample, median / p95 ms: Western ",
				report(times[0], SAMPLES), " batch ", report(times[1], SAMPLES))
	return true


func benchmark() -> void:
	for size in [12, 30, 60]:
		populate(size)
		if not trial(size, true):
			quit(1)
			return
		for repeat in 3:
			trial(size, false)
		for person in Grid.people:
			person.free()
		Grid.people.clear()
	if gained == 0 or lost == 0:
		quit(1)
		return
	print("PASS parity: ", checks, " states, ", gained, " spotted, ", lost, " lost")
	quit()
