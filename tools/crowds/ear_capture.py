"""Add hearing-only trace points to a disposable copy of the pinned game."""
from pathlib import Path
import subprocess

REV = "8cafb09274b901e1621c2ffdf05d8d38a1af7eaa"
OUTLAW = "src/bodies/outlaw_brain.gd"

SENSES = 'src/people/senses.gd'
REACTION = 'src/people/reaction.gd'
EVENTS = 'src/autoload/events.gd'


def original(source, name):
    return subprocess.check_output(["git", "-C", source, "show", f"{REV}:{name}"], text=True)


def check_copy(source, target, name):
    if target.resolve().is_relative_to(source.resolve()) or target.samefile(source / name):
        raise ValueError("Use private copies only")


def capture(source: Path, scratch: Path):
    # Each nonempty base64 row is one Godot Variant array. N opens a noise,
    # L is recorded before emitting heard, A is an anonymous outlaw decision,
    # R brackets civilian sense, P is a scheduled poll and T the actual turn.
    for name in (SENSES, REACTION, EVENTS, OUTLAW):
        target = scratch / name
        check_copy(source, target, name)
        lines = original(source, name).splitlines(True)
        if name == EVENTS:
            lines[87] += """\tnoise.connect(func(at: Vector3, loudness: float, kind: StringName, source: Node) -> void:
\t\tif Prof.on:
\t\t\tlab_record(["N", Engine.get_physics_frames(), at, loudness, kind, lab_id(source), source is Player or source is HumanBody]))
"""
            lines.append("""
func lab_id(node: Node) -> int:
\treturn node.get_instance_id() if is_instance_valid(node) else 0

func lab_record(data: Array) -> void:
\tprint("EAR_TRACE ", Marshalls.raw_to_base64(var_to_bytes(data)))
""")
        elif name == SENSES:
            lines[731] += """\tvar row := []
\tif Prof.on and is_instance_valid(body):
\t\trow = ["L", Events.lab_id(body), _rng.seed, _rng.state, _clock, body.physiology.is_conscious(), body.is_inside_tree(), Vector3.ZERO, 0, null, false, null, 0, _rng.state, 0]
		for connection in heard.get_connections():
			var receiver: Object = connection.callable.get_object()
			if receiver is OutlawBrain:
				row[14] = 1
			elif receiver is CivilianBrain:
				row[14] = 2
\tlab_noise(at, loudness, kind, source, row)
\tif not row.is_empty() and row[11] == null:
\t\tEvents.lab_record(row)

func lab_noise(at: Vector3, loudness: float, kind: StringName, source: Node, row: Array) -> void:
"""
            lines[736] += """\tif not row.is_empty():
\t\trow[7] = from
\t\trow[8] = body.physiology.deaf_ears()
"""
            lines[746] += """\tif not row.is_empty() and not hit.is_empty():
\t\trow[9] = hit.position
"""
            lines[758] += """\t\tif not row.is_empty():
\t\t\trow[10] = true
"""
            lines[767] = """\tif not row.is_empty():
\t\trow[11] = guess
\t\trow[12] = Events.lab_id(maker)
\t\trow[13] = _rng.state
\t\tEvents.lab_record(row)
""" + lines[767]
        elif name == OUTLAW:
            lines[576] += """	# Snapshot the inputs only on the original anonymous, active branch.
	var candidate := t != null and not senses.sees(t) and kind in MAN_SOUNDS
	var last := senses.last_known(t) if candidate else Vector3.INF
	var age := senses.since_known(t) if candidate else INF
	var outcome := [0, false]
	lab_alert(at, kind, t, outcome)
	if Prof.on:
		Events.lab_record(["A", Events.lab_id(body), Engine.get_physics_frames(), at, kind, mood == Mood.CALM, last, age, outcome[1], outcome[0]])

func lab_alert(at: Vector3, kind: StringName, t: Node3D, outcome: Array) -> void:
"""
            lines[578] = lines[578].replace("not crew.standing(_now).any(func(m: HumanBody) -> bool: return m.global_position.distance_to(at) < 3.0)", "not lab_friend(at, outcome)")
            lines.append("""
func lab_friend(at: Vector3, outcome: Array) -> bool:
	outcome[1] = crew.standing(_now).any(func(m: HumanBody) -> bool: return m.global_position.distance_to(at) < 3.0)
	return outcome[1]
""")
            for index, code in [(581, 1), (586, -1), (591, -2)]:
                lines[index] = f"\t\toutcome[0] = {code}\n" + lines[index]
        else:
            lines[184] += """\tvar trace := []
\tif Prof.on:
\t\ttrace = ["R", Events.lab_id(body), Engine.get_physics_frames(), k, where, Events.lab_id(by), body.global_position, _nerve(), shaken(), stage, kind, fear, start_frame, _claimed.keys() if stage == Stage.NONE else []]
\tlab_sense(k, where, by, d, f)
\tif not trace.is_empty():
\t\ttrace.append_array([stage, kind, fear, start_frame])
\t\tEvents.lab_record(trace)

func lab_sense(k: StringName, where: Vector3, by: Node3D, d: float, f: float) -> void:
"""
            lines[295] += """			if Prof.on:
				Events.lab_record(["P", Events.lab_id(body), Engine.get_physics_frames(), start_frame, _t])
"""
            lines[372] = """\tif Prof.on and stage == Stage.START and s == Stage.LOOK:
\t\tEvents.lab_record(["T", Events.lab_id(body), Engine.get_physics_frames(), start_frame])
""" + lines[372]
        target.write_text("".join(lines), encoding="utf8")


def release_cycles(source, scratch):
    """Release the terrain and town back-references only at final destruction."""
    name = "src/world/valley_ground.gd"
    target = scratch / name
    check_copy(source, target, name)
    target.write_text(original(source, name) + """
func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE:
		for block: Block in _blocks.values():
			block.parent = null
""", encoding="utf8")
    name = "src/people/valley_folk.gd"
    target = scratch / name
    check_copy(source, target, name)
    # ValleyFolk already has cleanup in NOTIFICATION_PREDELETE.
    text = original(source, name).replace("\t\t_waiting.clear()\n", "\t\t_waiting.clear()\n\t\tlab_release()\n")
    target.write_text(text + """
func lab_release() -> void:
	if happen:
		for child in [happen.money, happen.trouble, happen.last, happen.replies, happen.tomorrow, happen.strangers]:
			if child:
				child.hp = null
		if happen.strangers:
			happen.strangers.night.s = null
			happen.strangers.rough.s = null
	if badge and badge.job:
		badge.job.badge = null
		badge.job.papers.job = null
		badge.job.fines.job = null
""", encoding="utf8")


def warm_recordings(source, scratch):
    """Read the same WAVs on the main thread before the fight starts.

    In the headless fixture, off-thread ResourceLoader reads of the blast
    and train recordings leave zero-count RefCounteds in ObjectDB.
    """
    name = "src/audio/blast_sounds.gd"
    target = scratch / name
    check_copy(source, target, name)
    lines = original(source, name).splitlines(True)
    # Keep the Western cache and loader, replace just the task wrapper.
    lines[75] = ""
    lines[81] = lines[81].split(", true,")[0] + "\n"
    for i in range(76, 82):
        lines[i] = lines[i].removeprefix("\t")
    target.write_text("".join(lines), encoding="utf8")
    name = "src/audio/synth_sounds.gd"
    target = scratch / name
    check_copy(source, target, name)
    lines = original(source, name).splitlines(True)
    lines[210] += """	if ids == TrainSynth.WARM:
		for sound in ids:
			get_sound(sound)
		return
"""
    target.write_text("".join(lines), encoding="utf8")
