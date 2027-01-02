class_name Rules extends RefCounted
## What the AI team may add to a game. A made script extends Rules, fills in some of the hooks and uses the helpers.
## Each new try makes a fresh copy, so variables start over. Positions are Vector3 in metres: x and z lie on the ground, y is up.

var job: Job ## The running game. Read: money, done, left (seconds), crashes, target (name of the next stop).
var car: Car ## The player's vehicle. Read: x, z, yaw, speed (metres per second).
var root: Node3D ## Everything added to the world goes in here and is cleared for the next try.
var vehicle: Node3D ## What the player sees of their vehicle. Forward is -z.
var rng := RandomNumberGenerator.new()

# ---------- hooks to fill in ----------

## Once, when a try starts.
func setup() -> void: pass
## 60 times a second while playing.
func tick(_dt: float) -> void: pass
## The goods or the passenger are on board. `place` is where they go.
func picked_up(_place: String) -> void: pass
## Change what a drop-off pays.
func pay(fare: int) -> int: return fare
## After a drop-off, with what it paid.
func delivered(_fare: int) -> void: pass
## The player hit something.
func crashed(_hard: bool) -> void: pass

# ---------- helpers ----------

## Show a short message. kind: "info", "good" or "bad".
func say(text: String, kind := "info") -> void: job.notes.append({"kind": kind, "text": text.left(70)})
## Show a small label on screen, such as badge("Combo", "x3"). An empty value takes it away. At most 3.
func badge(name: String, value: String) -> void:
	if value == "": job.badges.erase(name)
	elif job.badges.has(name) or job.badges.size() < 3: job.badges[name] = value.left(18)
## Add money, or take it with a negative number. Never falls below zero.
func add_money(n: int) -> void: job.money = maxi(0, job.money + n)
## Add seconds to the clock, or take them with a negative number.
func add_time(seconds: float) -> void: job.left = clampf(job.left + seconds, 1, 999)
## Money as text in the city's currency.
func cash(n: int) -> String: return job.cash(n)
## End the game.
func win() -> void: job.finish(true)
func lose() -> void: job.finish(false)
## Play a sound: "cash", "door", "bump", "crash", "win" or "lose".
func play(sound: String) -> void:
	if sound in ["cash", "door", "bump", "crash", "win", "lose"] and job.sounds.size() < 4: job.sounds.append(sound)
## The player's speed in km/h, and position.
func kmh() -> float: return absf(car.speed) * 3.6
func here() -> Vector3: return Vector3(car.x, 0, car.z)
## True while goods or a passenger are on board.
func loaded() -> bool: return job.phase == Job.DROP
## Metres from the player to a position.
func metres_to(at: Vector3) -> float: return Vector2(at.x - car.x, at.z - car.z).length()
## A spot on the player's route this many metres ahead, on the road. side moves it left (-) or right (+) in metres.
func ahead(metres: float, side := 0.0) -> Vector3:
	var p := job.path
	if p == null or p.length < 1: return here() + Vector3(car.fx, 0, car.fz) * metres
	var s := minf(job.along + metres, p.length)
	var a := p.at(maxf(0, s - 2))
	var b := p.at(s)
	var d := (b - a).normalized()
	return Vector3(b.x - d.y * side, 0, b.y + d.x * side)
## A random spot on a street between two distances from the player. Vector3.INF if there is none.
func street(from: float, to: float) -> Vector3:
	for i in 12:
		var a := rng.randf() * TAU
		var r := rng.randf_range(from, to)
		var s := job.city.roads.snap(car.x + cos(a) * r, car.z + sin(a) * r, 60, true)
		if s and metres_to(Vector3(s.x, 0, s.z)) >= from * .8: return Vector3(s.x, 0, s.z)
	return Vector3.INF
## Put a simple shape in the world: "box", "ball", "tube", "cone" or "ring". size is width, height, depth. Returns the node; move it with .position, turn it with .rotation.
func shape(kind: String, size: Vector3, color: Color, at := Vector3.ZERO, glow := false) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	var unit: PrimitiveMesh
	match kind:
		"ball":
			unit = SphereMesh.new()
			unit.radial_segments = 16
			unit.rings = 8
		"tube", "cone":
			unit = CylinderMesh.new()
			unit.radial_segments = 14
			unit.height = 1
			if kind == "cone": unit.top_radius = 0
		"ring":
			unit = TorusMesh.new()
			unit.rings = 18
			unit.ring_segments = 8
			unit.inner_radius = .38
			unit.outer_radius = .5
		_: unit = BoxMesh.new()
	n.mesh = unit
	n.scale = size
	var key := color.to_html() + str(glow)
	if not _paints.has(key): _paints[key] = Vehicle.paint(color, .6, false, glow)
	n.material_override = _paints[key]
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.position = at
	if root.get_child_count() < 400: root.add_child(n)
	return n
## Floating words in the world.
func sign_text(text: String, color: Color, at: Vector3, height := 1.0) -> Label3D:
	var n := Label3D.new()
	n.text = text.left(40)
	n.modulate = color
	n.font = load("res://fonts/text.ttf")
	n.font_size = 64
	n.pixel_size = height / 64
	n.outline_size = 16
	n.billboard = BaseMaterial3D.BILLBOARD_FIXED_Y
	n.position = at
	if root.get_child_count() < 400: root.add_child(n)
	return n
## Fix a shape or sign to the player's vehicle, at a position measured from its middle.
func fix_to_vehicle(node: Node3D, at: Vector3) -> void:
	node.reparent(vehicle, false)
	node.position = at
	node.add_to_group("made")
## Take something out of the world.
func remove(node: Node) -> void:
	if is_instance_valid(node): node.queue_free()

# ---------- used by the engine ----------

static var _paints := {}
static var _made := {}
static var broken: Array[String] = []

## The scripts that came with a design, ready to run. A script that does not compile is left out.
static func of(spec: Dictionary) -> Array[GDScript]:
	var out: Array[GDScript] = []
	var code: Variant = spec.get("code")
	if not code is Dictionary: return out
	for part: String in ["rules", "scenery"]:
		var text := str(code.get(part, ""))
		if text.strip_edges() == "": continue
		if not _made.has(part):
			var s := GDScript.new()
			s.source_code = text
			s.resource_path = "res://made/%s.gd" % part
			_made[part] = s if s.reload() == OK and s.get_base_script() == Rules else null
			if _made[part] == null: broken.append(part)
		if _made[part]: out.append(_made[part])
	return out

static func start(spec: Dictionary, job_: Job, root_: Node3D, vehicle_: Node3D, seed_: int) -> void:
	for n in root_.get_children(): n.free()
	for n in vehicle_.get_children():
		if n.is_in_group("made"): n.free()
	for s in of(spec):
		var r: Rules = s.new()
		r.job = job_
		r.car = job_.car
		r.root = root_
		r.vehicle = vehicle_
		r.rng.seed = seed_
		job_.mods.append(r)
		r.setup()
