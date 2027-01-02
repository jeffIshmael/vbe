class_name Job extends RefCounted
## The rules of a delivery or taxi game: orders, the clock, money, winning and losing. Draws nothing, so a test driver can run it alone.

const REACH := 11.0 ## Stop this close to the target, in metres.
const WET := {"clear": 1.0, "fog": 1.0, "rain": .84, "snow": .7}

enum {PICKUP, DROP, WON, LOST}

var spec: Dictionary
var m: Dictionary ## The mission part of the design.
var city: City
var traffic: Traffic
var car: Car
var phase := PICKUP
var left := 0.0 ## Seconds on the clock.
var time := 0.0
var money := 0
var fare := 0
var done := 0
var hold := 0.0
var tx := 0.0 ## The target.
var tz := 0.0
var target := ""
var path: Roads.Path
var along := 0.0
var street_width := 6.0
var notes: Array[Dictionary] = []
var sounds: Array[String] = []
var crashes := 0
var top := 0.0
var metres := 0.0
var mods: Array[Rules] = [] ## What the AI team added.
var badges := {} ## Small labels those scripts show.
var marks: Array[Dictionary] = [] ## When each drop-off happened, for setting a fair clock.
var _replan := 0.0
var _cool := 0.0
var _lost := 0.0
var _off := 0.0
var _tick := 0
var _used: Array[String] = []
var _rng := RandomNumberGenerator.new()

func _init(design: Dictionary, c: City, t: Traffic, seed_value := 1) -> void:
	spec = design
	m = spec.mission
	city = c
	traffic = t
	_rng.seed = seed_value
	var bike: bool = spec.car.model in Vehicle.TWO_WHEELS
	car = Car.new(spec.car.topSpeedKmh / 3.6, spec.car.acceleration, spec.car.grip * WET[spec.weather], bike)
	left = m.timeLimitSec
	var at := city.to_world(spec.start.lat, spec.start.lon)
	var s := city.roads.snap(at.x, at.y, 300, true, 1, 5, 25)
	if s == null: s = city.roads.snap(at.x, at.y, 900, true)
	if s: put(s)
	else: car.place(at.x, at.y, 0)
	_next()

var over: bool:
	get: return phase >= WON

func cash(n: int) -> String:
	var t := str(n)
	for i in range(t.length() - 3, 0, -3): t = t.insert(i, ",")
	return str(m.currency) + t

func put(s: Roads.Spot) -> void:
	var e := city.roads.at(s.street, s.s)
	var off := 0.0 if city.roads.one_way(s.street) else city.roads.width(s.street) * .23 * (1 if city.left else -1)
	car.place(e.x + e.w * off, e.y - e.z * off, Car.yaw_of(e.z, e.w))

func _say(kind: String, text: String) -> void: notes.append({"kind": kind, "text": text})

func _near(x: float, z: float) -> Roads.Spot:
	var s := city.roads.snap(x, z, 200, true, 1, 5, 8)
	return s if s else city.roads.snap(x, z, 400, true)

## Choose where to go next.
func _next() -> void:
	if phase == PICKUP: # someone waits on a street a short drive away
		var waiting := "your next passenger" if m.type == "taxi" else str(m.cargo)
		for i in 60:
			var a := _rng.randf() * TAU
			var r := 170 + _rng.randf() * 200
			var s := _near(car.x + cos(a) * r, car.z + sin(a) * r)
			if s == null: continue
			var d := Vector2(s.x - car.x, s.z - car.z).length()
			if d < 130 or d > 480: continue
			var p := _plan(s.x, s.z)
			if p == null or not p.complete or p.length > (d * 1.6 if i < 40 else 900.0): continue
			_aim(s.x, s.z, waiting, p)
			return
		var s := city.roads.snap(car.x, car.z, 400, true)
		if s: _aim(s.x, s.z, waiting, _plan(s.x, s.z))
		return
	var all: Array[Dictionary] = []
	for p: Dictionary in m.places:
		var at := city.to_world(p.lat, p.lon)
		all.append({"name": p.name, "x": at.x, "z": at.y, "km": Vector2(at.x - car.x, at.y - car.z).length() / 1000})
	var ok := all.filter(func(p: Dictionary) -> bool: return p.km >= m.minKm and p.km <= m.maxKm and not p.name in _used)
	if ok.is_empty():
		_used.clear()
		ok = all.filter(func(p: Dictionary) -> bool: return p.km >= m.minKm)
		ok.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.km < b.km)
		ok = ok.slice(0, 3)
	if ok.is_empty():
		all.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a.km > b.km)
		ok = all.slice(0, 2)
	# one-way streets can turn a short hop into a long detour, so places are judged by the real route
	var best := {}
	var best_len := 1e18
	for i in mini(7, ok.size()):
		var p: Dictionary = ok.pop_at(_rng.randi() % ok.size())
		var route := _plan(p.x, p.z)
		var l := route.length if route and route.complete else 9000.0
		if l < best_len:
			best_len = l
			best = {"p": p, "route": route}
		if l <= m.maxKm * 1150: break
	_used.append(best.p.name)
	_aim(best.p.x, best.p.z, best.p.name, best.route)
	var km := minf(m.maxKm * 1.6, (path.length if path else best.p.km * 1300) / 1000)
	var raw: float = m.baseFare + m.farePerKm * km
	var unit := pow(10, maxf(0, floorf(log(maxf(raw, 1)) / log(10)) - 1))
	fare = maxi(1, int(roundf(raw / unit) * unit))

func _aim(x: float, z: float, name: String, p: Roads.Path) -> void:
	tx = p.x[-1] if p and p.complete else x
	tz = p.z[-1] if p and p.complete else z
	target = name
	path = p
	along = 0

## The quickest way to a place. Either side of a divided road will do.
func _plan(x: float, z: float) -> Roads.Path:
	var r := city.roads
	var from := r.snap(car.x, car.z, 100, true)
	if from == null: from = r.snap(car.x, car.z, 500, true)
	if from == null: return null
	var near := _near(x, z)
	if near == null: return r.route(from, x, z, null, car.fx, car.fz)
	var best := r.route(from, near.x, near.z, near, car.fx, car.fz)
	if not r.one_way(near.street): return best
	for st in r.near(near.x, near.z, 0):
		if st == near.street or not r.is_open(st) or r.grade(st) > 5 or r.length(st) < 8: continue
		var o := _closest(st, near.x, near.z)
		if o.dist > 38 or absf(o.dx * near.dx + o.dz * near.dz) < .85: continue
		var p := r.route(from, o.x, o.z, o, car.fx, car.fz)
		if p and (best == null or (p.complete and (not best.complete or p.length < best.length))):
			best = p
		break
	return best

func _closest(st: int, x: float, z: float) -> Roads.Spot:
	var o := Roads.Spot.new()
	o.street = st
	var l := city.roads.length(st)
	var s := 0.0
	while s <= l:
		var e := city.roads.at(st, s)
		var d := Vector2(e.x - x, e.y - z).length()
		if d < o.dist:
			o.dist = d
			o.s = s
			o.x = e.x
			o.z = e.y
			o.dx = e.z
			o.dz = e.w
		s += 6
	return o

func step(dt: float, input: Car.Controls) -> void:
	if over:
		input.throttle = 0
		input.steer = 0
		input.brake = .6 if car.speed > .5 else 0.0
		car.step(dt, input, city)
		return
	time += dt
	left -= dt
	_tick += 1
	var c := car
	if _tick % 6 == 1:
		var s := city.roads.snap(c.x, c.z, 60)
		street_width = city.roads.width(s.street) if s else 6.0
		_off = maxf(0, s.dist - street_width / 2 - 2.5) if s else 50.0
	c.step(dt, input, city, .55 if _off > 0 else 0.0)
	top = maxf(top, c.speed)
	metres += absf(c.speed) * dt
	_cool -= dt
	var crash := maxf(c.impact, traffic.step(dt, c))
	if crash > 3.5 and _cool < 0:
		_cool = .6
		crashes += 1
		sounds.append("crash" if crash > 9 else "bump")
		for r in mods: r.crashed(crash > 9)
	# a long way off the streets means water, rail yards or the edge of the map
	_lost = _lost + dt if _off > 45 or Vector2(c.x, c.z).distance_to(city.centre) > City.RADIUS - 60 else 0.0
	if _lost > 1.2:
		_lost = 0
		var s := city.roads.snap(c.x, c.z, 600, true)
		if s:
			put(s)
			_say("info", "Back on the road.")
			_replan = 0
	_replan -= dt
	if path:
		var q := path.snap(c.x, c.z, along)
		along = q.x
		if _replan <= 0 and (q.y > 28 or (not path.complete and path.length - along < 500)): _again()
	elif _replan <= 0: _again()
	if Vector2(c.x - tx, c.z - tz).length() < REACH and absf(c.speed) < 4.5:
		hold += dt
		if hold > .55: _arrive()
	else: hold = maxf(0, hold - dt * 2)
	for r in mods: r.tick(dt)
	if over: return
	if money >= m.target: _end(true)
	elif left <= 0:
		left = 0
		_end(false)

func _again() -> void:
	_replan = 1.2
	var was := path.complete if path else false
	var p := _plan(tx, tz)
	if p:
		path = p
		along = 0
		if p.complete and not was:
			tx = p.x[-1]
			tz = p.z[-1]

func _arrive() -> void:
	hold = 0
	if phase == PICKUP:
		phase = DROP
		_next()
		sounds.append("door")
		_say("info", "“%s, please.”" % target if m.type == "taxi" else "Take %s to %s." % [m.cargo, target])
		for r in mods: r.picked_up(target)
		return
	for r in mods: fare = clampi(r.pay(fare), 0, 100000000)
	money += fare
	done += 1
	marks.append({"t": time, "money": money})
	left += m.bonusSec
	sounds.append("cash")
	_say("good", "%s: %s%s" % ["Fare paid" if m.type == "taxi" else "Delivered", cash(fare), ", plus %d seconds" % m.bonusSec if m.bonusSec else ""])
	phase = PICKUP
	for r in mods: r.delivered(fare)
	if over: return
	if money < m.target: _next()

func finish(won: bool) -> void:
	if not over: _end(won)

func _end(won: bool) -> void:
	phase = WON if won else LOST
	sounds.append("win" if won else "lose")

## Metres still to drive.
func to_go() -> float:
	if path == null: return Vector2(car.x - tx, car.z - tz).length()
	return maxf(0, path.length - along) + (0.0 if path.complete else Vector2(tx - path.x[-1], tz - path.z[-1]).length())

## Which way to go now, for the arrow on screen.
func guide() -> float:
	if path and path.length - along > 30:
		var p := path.at(along + 22)
		return Car.yaw_of(p.x - car.x, p.y - car.z)
	return Car.yaw_of(tx - car.x, tz - car.z)
