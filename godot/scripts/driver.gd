class_name Driver extends RefCounted
## Plays the delivery job by itself. Every new game has to be won by this driver before anyone else plays it.

var input := Car.Controls.new()
var s := 0.0
var stuck := 0.0
var _lane := 1.7
var _side := 1.7
var _last: Roads.Path

func drive(job: Job, dt: float) -> Car.Controls:
	if job.path == null:
		input.throttle = 0
		input.brake = 1
		input.steer = 0
		return input
	if job.path != _last:
		_last = job.path
		s = 0
	var c := job.car
	var left := Vector2(c.x - job.tx, c.z - job.tz).length()
	var at := job.path.at(job.along + 4)
	var v := maxf(0, c.speed)
	var k := 1.0 if job.city.left else -1.0
	var lanes: Array[float] = [1.7 * k, -1.7 * k, 4.6 * k, -4.6 * k]
	var best := 0
	var low := 1e9
	for i in 4: # look along the route for slower cars and pick the clearest side to pass on
		var t := i * 3.0 + absf(lanes[i] - _lane) * 1.5 + (40.0 if i > 1 and job.street_width < 12 else 0.0)
		for n in job.traffic.cars:
			if not n.on: continue
			var dx := n.x - c.x
			var dz := n.z - c.z
			var f := dx * at.z + dz * at.w
			if f < -3 or f > 14 + v * 1.6: continue
			if absf((n.x - at.x) * at.w - (n.z - at.y) * at.z - lanes[i]) < 2.4: t += 60 - f
		if t < low:
			low = t
			best = i
	_lane = lanes[best]
	_side += clampf(_lane - _side, -dt * 5, dt * 5)
	_follow(c, job.path, dt, 11.0 if low > 45 else 28.0, job.path.complete, 0.0 if left < 30 else _side)
	if left < Job.REACH - 2:
		input.throttle = 0
		input.brake = 1.0 if c.speed > .5 else 0.0
	return input

func _follow(c: Car, p: Roads.Path, dt: float, limit: float, stop: bool, lane: float) -> void:
	s = p.snap(c.x, c.z, s).x
	var v := maxf(0, c.speed)
	var t := p.at(s + 5.5 + v * .42)
	var a := angle_difference(c.yaw, Car.yaw_of(t.x + t.w * lane - c.x, t.y - t.z * lane - c.z))
	input.steer = clampf(-a * 2.6, -1, 1)
	if stuck < 0:
		stuck += dt
		input.steer *= -1
	elif absf(c.speed) < 1.2 and input.throttle > .3:
		stuck += dt
		if stuck > 1.1: stuck = -1.3
	else: stuck = maxf(0, stuck - dt)
	var h := p.at(s)
	var here := Car.yaw_of(h.z, h.w)
	var d := 6.0
	while d < 90:
		var q := p.at(s + d)
		var turn := absf(angle_difference(here, Car.yaw_of(q.z, q.w)))
		if turn > .3: limit = minf(limit, sqrt(pow(maxf(5.5, 21 - turn * 11), 2) + 18 * maxf(0, d - 9)))
		d += 7
	if stop: limit = minf(limit, sqrt(16 * maxf(0, p.length - s - 2)))
	if absf(a) > .9: limit = minf(limit, 6)
	if stuck < 0:
		input.throttle = 0
		input.brake = 1
	else:
		input.throttle = minf(1, (limit - v) * .5 + .15) if v < limit else 0.0
		input.brake = minf(1, (v - limit) * .25) if v > limit + 1 else 0.0
