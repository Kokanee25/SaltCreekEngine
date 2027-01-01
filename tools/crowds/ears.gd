extends SceneTree
const Listener = preload("res://listener.gd")
var tape := []
var errors := 0

func _init():
	call_deferred("run")

func check(ok: bool, label: String, detail):
	if not ok:
		if errors < 4: push_error(label + " " + str(detail))
		errors += 1

# The game supplies visibility, the first world hit and pre-callback state.
# Replay the reservation table continuously, including non-audio stimuli.
func verify():
	var native := EarBatch.new()
	var rng := RandomNumberGenerator.new()
	var file := FileAccess.open("res://trace", FileAccess.READ)
	var n := []
	var initialized := false
	var heard := 0
	var counts := {}
	var due_by_id := {}
	var starts := []
	var actual := []
	while not file.eof_reached():
		var line := file.get_line()
		if line.is_empty(): continue
		var row: Array = bytes_to_var(Marshalls.base64_to_raw(line))
		counts[row[0]] = counts.get(row[0], 0) + 1
		match row[0]:
			"N":
				n = row
				tape.append([n, []])
			"L":
				tape.back()[1].append(row)
				var ears: int = row[8] if row[5] and row[6] and row[1] != n[5] else -1
				var wall: Vector3 = row[9] if row[9] != null else Vector3.INF
				var err := native.listen(n[2], n[3], n[4] == &"fuse", [row[7]], [ears], [wall])[0]
				rng.seed = row[2]
				rng.state = row[3]
				var guess = null
				var maker := 0
				if err >= 0:
					heard += 1
					guess = n[2] + Vector3(rng.randf_range(-err, err), 0, rng.randf_range(-err, err))
					if n[6] and row[10]: maker = n[5]
				check(var_to_bytes([guess, maker, rng.state]) == var_to_bytes(row.slice(11,14)), "heard", [n, row, guess])
			"A":
				var near := native.plausible(row[3], row[6], row[7])
				var code := native.alert(row[4], row[5], near, row[8])
				check(code == row[9], "anonymous alert", [row, code])
			"R":
				if not initialized and row[9] == 0:
					native.reset_claims(row[13])
					initialized = true
				var spec: Dictionary = Listener.STIMULI[row[3]]
				var r := native.sense(row[2], Engine.physics_ticks_per_second, row[4], row[6],
					row[9], row[11], row[3] == &"shot_seen" and row[10] == &"shot",
					row[7], row[8], spec.fear, spec.reach)
				var stage: int = 1 if r[0] > 0 else (2 if r[0] == -2 else row[9])
				var kind: StringName = row[10] if r[0] == 0 else row[3]
				var fear: float = row[11] if r[0] == 0 else r[2]
				var due: int = int(r[0]) if r[0] > 0 else row[12]
				if r[0] > 0: due_by_id[row[1]] = due
				check(var_to_bytes([stage, kind, fear, due]) == var_to_bytes(row.slice(14)), "sense", [row, r])
			"P":
				var due: int = due_by_id.get(row[1], row[3])
				check(due == row[3], "due frame changed", row)
				if native.start(row[2], due, row[4], false, 0, 0): starts.append([row[1], row[2], due])
			"T": actual.append(row.slice(1))
			_: check(false, "unknown row", row)
	check(not starts.is_empty() and starts == actual, "starts", [starts.size(), actual.size()])
	check(heard > 0 and counts.get("A", 0) > 0 and initialized, "incomplete capture", counts)
	print("EAR live ", counts, " heard=", heard, " errors=", errors)

func run():
	verify()
	crossover()
	if not errors:
		var events := prepare()
		if not errors:
			for size in [12, 60]: bench(events, size)
	if not errors: print("EAR PASS")
	quit(int(errors > 0))

# Use a stable group of twelve frequent listeners. The live check above
# covers everyone, including arrivals, departures and noises before spawn.
func prepare() -> Array:
	var frequency := {}
	var outlaws := {}
	for packet in tape:
		for row in packet[1]:
			if row[14] == 1: outlaws[row[1]] = true
			frequency[row[1]] = frequency.get(row[1], 0) + int(row[11] != null)
	var ids := frequency.keys()
	ids.sort_custom(func(a, b):
		if outlaws.has(a) != outlaws.has(b): return outlaws.has(a)
		return frequency[a] > frequency[b] if frequency[a] != frequency[b] else a < b)
	if ids.size() < 12:
		check(false, "too few listeners", ids.size())
		return []
	ids.resize(12)
	var events := []
	for packet in tape:
		var rows := {}
		for row in packet[1]:
			if row[1] in ids: rows[row[1]] = row
		if rows.size() == 12: events.append([packet[0], rows])
	check(events.size() > 5, "insufficient complete noises", events.size())
	return events

func send(group, native: EarBatch, point: Vector3, reach: float, kind: StringName, source: Node):
	if not native:
		for p in group: p._on_noise(point, reach, kind, source)
		return
	var eyes := PackedVector3Array()
	var ears := PackedInt32Array()
	var walls := PackedVector3Array()
	for p: Listener in group:
		var body := p.body
		var eligible := is_instance_valid(body) and body != source and body.awake and body.inside
		eyes.append(p.position)
		ears.append(body.deaf if eligible else -1)
		walls.append(p.observation.get("position", Vector3.INF))
	var results := native.listen(point, reach, kind == &"fuse", eyes, ears, walls)
	for i in group.size():
		var p: Listener = group[i]
		if results[i] != -2: p.rays += 1
		if results[i] >= 0:
			p.commit(point, kind, source, eyes[i], results[i])

func replay(events, size, rust, checking, actors) -> Array:
	Listener._claimed.clear()
	Listener._claimed_low = 0
	var native := EarBatch.new() if rust else null
	var group := []
	var trace := []
	var states := []
	var times := []
	var pending := []
	var mapping := {}
	var order := []
	var first: int = events[0][0][1]
	var cursor := 0
	for i in size:
		var p := Listener.new()
		p.native = native
		p.checking = checking
		p.trace = trace
		p.slot = i
		p.body = actors[i]
		p.body.wakes = 0
		p.body.position = Vector3.ZERO
		p.body.pose = &""
		p.brain.dials.nerve = (i % 5) * 0.25
		p._shaken_s = 2.0 if i % 6 == 0 else 0.0
		p._rng.seed = 235 + i
		p._start_rng.seed = 483 + i
		var role: int = events[0][1].values()[i % 12][14]
		if role: p.connect_brain(role == 1)
		if i % 4 == 1: p.target = actors[size]
		if i % 8 == 1: p.crew.friends.append(actors[0])
		group.append(p)
		if i < 12: mapping[events[0][1].keys()[i]] = i
	for tick in range(first, events.back()[0][1] + 85):
		Listener.tick = tick
		var usec := 0
		var active := false
		var stepped := false
		while cursor < events.size() and events[cursor][0][1] == tick:
			active = true
			var n: Array = events[cursor][0]
			var rows: Dictionary = events[cursor][1]
			var source: Node = null
			if n[5]: source = actors[mapping.get(n[5], size)] if n[6] else actors[size + 1]
			order.clear()
			for copy in range(size / 12):
				for id in rows:
					var r: Array = rows[id]
					var p: Listener = group[mapping[id] + 12 * copy]
					p.position = r[7]
					if id != n[5]: p.body.position = p.position + Vector3.DOWN * 1.6
					p.body.awake = r[5]
					p.body.inside = r[6] and (not copy or id != n[5])
					p.body.deaf = r[8]
					p.observation = {} if r[9] == null else {"position": r[9]}
					p.visible = r[10]
					p.watching = false
					p._clock = r[4]
					p.last = p.body.position
					p.age = 3.0
					order.append(p)
			var start := Time.get_ticks_usec()
			send(order, native, n[2], n[3], n[4], source)
			usec += Time.get_ticks_usec() - start
			cursor += 1
		var before := Time.get_ticks_usec()
		for p: Listener in group:
			if p.stage == Listener.Stage.START and (tick + p.slot) % 5 != 0:
				stepped = true
				p.advance(1.0 / 60)
		usec += Time.get_ticks_usec() - before
		if active: times.append(usec)
		elif stepped: pending.append(usec)
		if checking:
			for p in group: states.append(p.snapshot())
	return [trace, states, times, pending]

func bench(events, size):
	var actors := []
	for i in size + 2:
		var a := Listener.HumanBody.new() if i <= size else Node3D.new()
		root.add_child(a)
		actors.append(a)
	var control := replay(events, size, false, true, actors)
	var rust := replay(events, size, true, true, actors)
	check(var_to_bytes(control[0]) == var_to_bytes(rust[0]), "order or payload", size)
	for i in control[1].size():
		if control[1][i] != rust[1][i]:
			check(false, "state", [i, bytes_to_var(control[1][i]), bytes_to_var(rust[1][i])])
			break
	print("EAR replay people=", size, " ordered=", control[0].size(), " states=", control[1].size(),
		" noises=", events.size(), " noise ticks=", control[2].size())
	if not errors:
		var roles := {}
		for r in events[0][1].values(): roles[r[14]] = roles.get(r[14], 0) + 1
		print("EAR roles ", roles, " quiet starts pending=", control[3].size())
		# Compare the same tick in each trial. Each trial has a fresh warmup
		# followed by 20 matched repetitions. Never time trace serialization.
		var best := [[[], []], [[], []]]
		for trial in 3:
			for rep in 21:
				for arm in 2:
					var idx := (arm + rep + trial) % 2
					var result := replay(events, size, idx == 1, false, actors)
					if rep == 0: continue
					for part in 2:
						var values: Array = result[part + 2]
						var times: Array = best[idx][part]
						for i in values.size():
							var slot: int = (rep - 1) * values.size() + i
							if trial == 0: times.append(values[i])
							else: times[slot] = mini(times[slot], values[i])
		for idx in 2:
			for part in 2:
				var values: Array = best[idx][part]
				values.sort()
				if values.is_empty(): continue
				print("EAR best us people=", size, " rust=", idx, " pending_only=", part, " count=", values.size(),
					" total=", values.reduce(func(a,b): return a+b), " median=", values[values.size()/2],
					" p95=", values[ceili(values.size()*0.95)-1], " max=", values.back())
	for a in actors: a.free()

# Follow one shooter from anonymous to seen to lost. The control receives
# the expected sight flags; the port uses the actual SightBatch transitions.
func crossover():
	var shooter := Listener.HumanBody.new()
	var body := Listener.HumanBody.new()
	root.add_child(shooter)
	root.add_child(body)
	var expected := []
	for rust in [false, true]:
		Listener._claimed.clear()
		Listener._claimed_low = 0
		var sight := SightBatch.new()
		var id := shooter.get_instance_id()
		var p := Listener.new()
		p.body = body
		p.body.wakes = 0
		p.body.position = Vector3.ZERO
		p.body.pose = &""
		p.trace = []
		p.checking = true
		p._rng.seed = 7
		p._start_rng.seed = 19
		if rust: p.native = EarBatch.new()
		p.connect_brain(false)
		var states := []
		for i in 16:
			Listener.tick = i + 100
			p._clock = i
			var spotted: bool = i == 1
			if rust:
				var change := sight.observe(1, i + 1, i, 1, [id], [Vector3.ZERO], [0], [0], [int(spotted)])
				if not change.is_empty(): p.watching = change[0] > 0
			else: p.watching = spotted
			if i == 2: p.observation = {"position": Vector3(1, 0, 0)}
			if i == 3: p.body.deaf = 2
			if i == 4: p.body.inside = false
			if i == 5: p.body.inside = true
			send([p], p.native, Vector3(3, 0, 0), 100, &"fuse" if i == 2 else &"gunshot", shooter)
			if i == 6:
				p.stage = Listener.Stage.ACT
				p.fear = 0.1
				p.respond(&"at_me", Vector3.ZERO, shooter)
			if i == 7: p.respond(&"down", Vector3.ZERO, shooter)
			states.append(p.snapshot())
		check(p.sounds.size() == 8 and p.known.has(shooter), "mixed memory", rust)
		if rust:
			check(states == expected[0] and var_to_bytes(p.trace) == expected[1], "crossover", rust)
			sight.forget(id)
		else:
			expected = [states, var_to_bytes(p.trace)]
		body.deaf = 0
	shooter.free()
	body.free()
