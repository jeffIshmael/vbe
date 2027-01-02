class_name Traffic extends Node3D
## Other cars, which follow the real streets near the player.

class Npc:
	var on := false
	var kind := 0
	var street := 0
	var fwd := true
	var s := 0.0
	var x := 0.0
	var z := 0.0
	var yaw := 0.0
	var v := 0.0
	var max_v := 10.0
	var limit := 10.0
	var lane := 0.0
	var hit := 0.0
	var kx := 0.0
	var kz := 0.0
	var spin := 0.0
	var wait := 0.0
	var color := Color.WHITE
	var next := -1 ## The street after this one, and which way along it.
	var next_fwd := true

const KINDS := ["sedan", "van", "kei"]
const PAINT := [0xf2f3f5, 0xd5d9de, 0x9aa3ad, 0x23262d, 0x23262d, 0xf2f3f5, 0x274a86, 0x8d1f2b, 0x3d6b57, 0xc7b79a]

var cars: Array[Npc] = []
var city: City
var _mm := [] ## For each kind: bodies, lights and wheels.
var _rng := RandomNumberGenerator.new()
var _tick := 0

func setup(c: City, count: int) -> void:
	city = c
	_rng.seed = 99
	for k: String in KINDS:
		_mm.append([_many(Vehicle.part(k, "body"), count, Vehicle.paint(Color.WHITE, .4), true), _many(Vehicle.part(k, "lights"), count, Vehicle.paint(Color.WHITE, 1, true, true)), _many(Vehicle.part(k, "wheel"), count * 4, Vehicle.paint(Color.WHITE, .7))])
	for i in count:
		var n := Npc.new()
		n.kind = 0 if i % 5 < 3 else (1 if i % 5 == 3 else 2)
		n.max_v = 9 + _rng.randf() * 5
		n.lane = _rng.randf()
		n.color = Look.rgb(PAINT[_rng.randi() % PAINT.size()])
		cars.append(n)

func _many(mesh: Mesh, count: int, mat: Material, tint := false) -> MultiMesh:
	var m := MultiMesh.new()
	m.transform_format = MultiMesh.TRANSFORM_3D
	m.use_colors = tint
	m.mesh = mesh
	m.instance_count = count
	m.visible_instance_count = 0
	var n := MultiMeshInstance3D.new()
	n.multimesh = m
	n.material_override = mat
	n.custom_aabb = AABB(Vector3(-1e5, -10, -1e5), Vector3(2e5, 100, 2e5))
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(n)
	return m

## The point a car should be at, some metres further on, in its own lane.
func _pose(n: Npc, ahead: float) -> Vector2:
	var r := city.roads
	var st := n.street
	var fwd := n.fwd
	var s := n.s + (ahead if fwd else -ahead)
	var l := r.length(st)
	if s < 0 or s > l:
		var over := -s if s < 0 else s - l
		if n.next < 0 or not r.alive(n.next): _pick(n)
		if n.next >= 0:
			st = n.next
			fwd = n.next_fwd
			l = r.length(st)
			s = minf(over, l) if fwd else maxf(0, l - over)
		else: s = clampf(s, 0, l)
	var p := r.at(st, s)
	var w := r.width(st)
	var off := 0.0
	if r.one_way(st): off = (-1.0 if n.lane < .5 else 1.0) * w * .22 if w > 7.5 else 0.0
	else: off = (-1.0 if city.left else 1.0) * (w * (.15 if n.lane < .5 else .36) if w > 11 else w * .23)
	if not fwd: off = -off
	return Vector2(p.x - p.w * off, p.y + p.z * off)

## Choose the street to take at the next junction. Straight on and bigger streets are more likely.
func _pick(n: Npc) -> void:
	var r := city.roads
	n.next = -1
	var key := r.end(n.street, n.fwd)
	var here := r.at(n.street, r.length(n.street) if n.fwd else 0.0)
	var dir := Vector2(here.z, here.w) * (1.0 if n.fwd else -1.0)
	var best := -1.0
	for st in r.meeting(key):
		if st == n.street or not r.is_open(st): continue
		for f: bool in [true, false]:
			if r.end(st, not f) != key or (not f and r.one_way(st)): continue
			var q := r.at(st, 0.0 if f else r.length(st))
			var c := (Vector2(q.z, q.w) * (1.0 if f else -1.0)).dot(dir)
			if c < -.6: continue
			var score := (1.2 + c) * (3 if r.grade(st) < 5 else 1) * (.25 + _rng.randf())
			if score > best:
				best = score
				n.next = st
				n.next_fwd = f

func _spawn(n: Npc, p: Car, least: float) -> void:
	var r := city.roads
	var a := _rng.randf() * TAU
	var d := least + _rng.randf() * (330 - least)
	var near := r.near(p.x + cos(a) * d, p.z + sin(a) * d, 0)
	if near.is_empty(): return
	var st := near[_rng.randi() % near.size()]
	if not r.is_open(st) or r.length(st) < 12 or (r.grade(st) > 4 and _rng.randf() > .12): return
	n.street = st
	n.fwd = r.one_way(st) or _rng.randf() < .5
	n.s = _rng.randf() * r.length(st)
	n.next = -1
	var q := _pose(n, 0)
	var t := _pose(n, 5)
	var gap := q.distance_to(Vector2(p.x, p.z))
	if gap < least or gap > 380: return
	for o in cars:
		if o.on and o != n and absf(o.x - q.x) + absf(o.z - q.y) < 13: return
	n.x = q.x
	n.z = q.y
	n.yaw = Car.yaw_of(t.x - q.x, t.y - q.y)
	n.v = n.max_v * .7
	n.limit = n.max_v
	n.on = true
	n.hit = 0
	n.wait = 0
	n.spin = 0

## Clear the streets and fill them again around a car.
func reset(p: Car) -> void:
	for c in cars: c.on = false
	for i in 14:
		for c in cars:
			if not c.on: _spawn(c, p, 35)

## Moves everyone. Returns how hard the player hit another car, in m/s.
func step(dt: float, p: Car) -> float:
	var bump := 0.0
	var r := city.roads
	_tick += 1
	for i in cars.size():
		var n := cars[i]
		if not n.on:
			if (_tick + i) % 6 == 0: _spawn(n, p, 130)
			continue
		var dp := Vector2(n.x - p.x, n.z - p.z).length()
		if dp > 420 or not r.alive(n.street) or (n.wait > 9 and dp > 70) or (n.hit > 7 and dp > 40):
			n.on = false
			continue
		if n.hit > 0: # knocked out of its lane, sliding to a stop
			n.hit += dt
			n.x += n.kx * dt
			n.z += n.kz * dt
			var f := exp(-2.6 * dt)
			n.kx *= f
			n.kz *= f
			n.yaw += n.spin * dt
			n.spin *= f
			if n.hit < 3:
				var w := city.wall(n.x, n.z, 1.2)
				n.x += w.x * w.z
				n.z += w.y * w.z
		else:
			if (_tick + i) % 6 == 0: n.limit = _ahead(n, p)
			var t := _pose(n, 3.5 + n.v * .5)
			var a := angle_difference(n.yaw, Car.yaw_of(t.x - n.x, t.y - n.z))
			var lim := minf(n.limit, maxf(3, n.max_v - absf(a) * 9))
			n.v += clampf(lim - n.v, -9 * dt, 3 * dt)
			n.wait = n.wait + dt if n.v < .5 else maxf(0, n.wait - dt)
			n.yaw += clampf(a * 4 * dt, -2 * dt, 2 * dt) * minf(1, n.v / 3 + .2)
			n.x -= sin(n.yaw) * n.v * dt
			n.z -= cos(n.yaw) * n.v * dt
			var adv := n.v * dt * maxf(.2, cos(a))
			n.s += adv if n.fwd else -adv
			var l := r.length(n.street)
			if n.s < 0 or n.s > l:
				if n.next < 0 or not r.alive(n.next): _pick(n)
				if n.next < 0:
					n.on = dp < 60
					n.fwd = not n.fwd
					n.s = clampf(n.s, 0, l)
					continue
				var over := -n.s if n.s < 0 else n.s - l
				n.street = n.next
				n.fwd = n.next_fwd
				l = r.length(n.street)
				n.s = minf(over, l) if n.fwd else maxf(0, l - over)
				n.next = -1
		if dp < 9: bump = maxf(bump, _touch(n, p))
	return bump

## The speed a driver is happy with, given what is in front.
func _ahead(n: Npc, p: Car) -> float:
	var fx := -sin(n.yaw)
	var fz := -cos(n.yaw)
	var lim := n.max_v
	var see := 9 + n.v * 1.3
	if n.wait < 6:
		for o in cars:
			if o == n or not o.on: continue
			var dx := o.x - n.x
			var dz := o.z - n.z
			if absf(dx) > see or absf(dz) > see: continue
			var f := dx * fx + dz * fz
			if f > 0 and f < see and absf(dz * fx - dx * fz) < 1.7: lim = minf(lim, 0.0 if f < 7 else maxf(0, -sin(o.yaw) * fx - cos(o.yaw) * fz) * o.v + (f - 7) * .5)
	var px := p.x - n.x
	var pz := p.z - n.z
	var g := px * fx + pz * fz
	if g > 0 and g < see and absf(pz * fx - px * fz) < 1.7: lim = minf(lim, 0.0 if g < 7 else maxf(0, p.vx * fx + p.vz * fz) + (g - 7) * .5)
	return lim

func _touch(n: Npc, c: Car) -> float:
	var hit := 0.0
	var fx := -sin(n.yaw)
	var fz := -cos(n.yaw)
	var reach := c.r + .92
	for a: float in [c.o, -c.o]:
		for b: float in [1.3, -1.3]:
			var dx := c.x + c.fx * a - n.x - fx * b
			var dz := c.z + c.fz * a - n.z - fz * b
			var d := maxf(.01, sqrt(dx * dx + dz * dz))
			if d > reach: continue
			var nx := dx / d
			var nz := dz / d
			var vx := n.kx if n.hit > 0 else fx * n.v
			var vz := n.kz if n.hit > 0 else fz * n.v
			var v := c.push(nx, nz, (reach - d) * .6, a, .1, vx, vz)
			n.x -= nx * (reach - d) * .4
			n.z -= nz * (reach - d) * .4
			if v > 1.5:
				n.kx = vx - nx * v * .75
				n.kz = vz - nz * v * .75
				n.spin += (nx * fz - nz * fx) * signf(b) * minf(2.5, v * .22)
				n.hit = maxf(n.hit, .01)
				n.v = 0
			hit = maxf(hit, v)
	return hit

func draw() -> void:
	var count := [0, 0, 0]
	for n in cars:
		if not n.on: continue
		var i: int = count[n.kind]
		count[n.kind] += 1
		var t := Transform3D(Basis(Vector3.UP, n.yaw), Vector3(n.x, 0, n.z))
		_mm[n.kind][0].set_instance_transform(i, t)
		_mm[n.kind][0].set_instance_color(i, n.color)
		_mm[n.kind][1].set_instance_transform(i, t)
		var long := .92 if n.kind == 2 else 1.47
		var wide := .64 if n.kind == 2 else .8
		var q := i * 4
		for z: float in [-long, long]:
			for x: float in [-wide, wide]:
				_mm[n.kind][2].set_instance_transform(q, t.translated_local(Vector3(x, .33, z)))
				q += 1
	for k in 3:
		_mm[k][0].visible_instance_count = count[k]
		_mm[k][1].visible_instance_count = count[k]
		_mm[k][2].visible_instance_count = count[k] * 4
