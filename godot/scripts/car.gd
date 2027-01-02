class_name Car extends RefCounted
## Arcade driving on flat ground. Yaw 0 faces north; positive steering turns right.

class Controls:
	var throttle := 0.0
	var brake := 0.0
	var steer := 0.0
	var hand := false

var top := 40.0 ## m/s
var accel := 7.0 ## m/s²
var grip := 10.0 ## m/s²
var r := .98 ## Half the width.
var o := 1.35 ## How far the two contact circles sit from the middle.
var x := 0.0
var z := 0.0
var yaw := 0.0
var vx := 0.0
var vz := 0.0
var steer := 0.0
var spin := 0.0
var slip := 0.0
var impact := 0.0
var roll := 0.0
var pitch := 0.0
var wheel := 0.0
var fx := 0.0 ## Which way the nose points.
var fz := -1.0
var speed: float:
	get: return vx * fx + vz * fz

func _init(top_speed: float, acceleration: float, tyre: float, bike := false) -> void:
	top = top_speed
	accel = acceleration
	grip = tyre
	if bike:
		r = .5
		o = .55

static func yaw_of(dx: float, dz: float) -> float: return atan2(-dx, -dz)

func aim() -> void:
	fx = -sin(yaw)
	fz = -cos(yaw)

func place(px: float, pz: float, facing: float) -> void:
	x = px
	z = pz
	yaw = facing
	vx = 0
	vz = 0
	spin = 0
	steer = 0
	aim()

func step(dt: float, i: Controls, city: City, drag := 0.0) -> void:
	var ox := fx
	var oz := fz
	var f := vx * fx + vz * fz
	var side := vx * -fz + vz * fx
	var before := f
	steer += clampf(i.steer - steer, -dt * 5, dt * 5)
	if i.throttle > 0: f += (16.0 if f < 0 else accel * maxf(0, 1 - (f / top) * (f / top))) * i.throttle * dt
	if i.brake > 0: f = maxf(0, f - 17 * i.brake * dt) if f > .4 else maxf(-9, f - 6 * i.brake * dt)
	if i.hand: f -= signf(f) * minf(absf(f), 5.5 * dt)
	f -= f * (.035 + drag) * dt
	if i.throttle == 0 and i.brake == 0: f -= signf(f) * minf(absf(f), 1.6 * dt)
	var v := absf(f)
	var lock := .58 / (1 + v * .055)
	var cap := grip * (1.25 if i.hand else 1.0) / maxf(v, 3)
	var want := clampf(f * tan(steer * lock) / 2.6, -cap, cap)
	if i.hand and v > 6: want *= 1.45
	spin += (want - spin) * minf(1, dt * (5 if i.hand else 11))
	yaw -= spin * dt
	side *= exp(-(1.3 if i.hand else 7.5) * dt)
	slip = absf(side)
	aim()
	var k := .25 if i.hand else .8 # speed keeps its direction for a moment as the nose turns, which is the drift
	vx = (ox + (fx - ox) * k) * f + -oz * side
	vz = (oz + (fz - oz) * k) * f + ox * side
	x += vx * dt
	z += vz * dt
	impact = 0
	wheel += f * dt / .33
	roll += (spin * f * -.0045 - roll) * minf(1, dt * 7)
	pitch += ((f - before) / dt * .0032 - pitch) * minf(1, dt * 7)
	for q: float in [o, -o]:
		for n in 2:
			var h := city.wall(x + fx * q, z + fz * q, r)
			if h.z <= 0: break
			push(h.x, h.y, h.z, q, .25)

## Resolve a contact at distance q along the body. Returns how hard it was.
func push(nx: float, nz: float, depth: float, q: float, bounce: float, ovx := 0.0, ovz := 0.0) -> float:
	x += nx * depth
	z += nz * depth
	var vn := (vx - ovx) * nx + (vz - ovz) * nz
	if vn >= 0: return 0
	vx -= nx * vn * (1 + bounce)
	vz -= nz * vn * (1 + bounce)
	var t := 1 - minf(.25, -vn * .015)
	vx *= t
	vz *= t
	yaw += (fx * nz - fz * nx) * -signf(q) * minf(.05, -vn * .006)
	aim()
	impact = maxf(impact, -vn)
	return -vn
