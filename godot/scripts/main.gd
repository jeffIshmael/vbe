extends Node3D
## Runs one game from its design: loads the city, then start screen, play and result.

const STEP := 1.0 / 60

var source := Source.new()
var city := City.new()
var traffic := Traffic.new()
var vehicle := Vehicle.new()
var sound := Sound.new()
var hud := Hud.new()
var cam := Camera3D.new()
var job: Job
var driver := Driver.new()
var spec := {}
var look: Look
var mode := "load"
var auto := false ## The test driver is at the wheel.
var _seed := 1
var _behind := 0.0
var _clock := 0.0
var _gap := 7.0
var _shake := 0.0
var _prev := Vector3.ZERO ## The vehicle one step ago: x, z, yaw.
var _sky: MeshInstance3D
var _beam: MeshInstance3D
var _crate: MeshInstance3D
var _line := ImmediateMesh.new()
var _rain: ShaderMaterial
var _need := 1
var _frames := 0
var _slow := 0
var _spent := 0.0
var _fps := 60.0
var _phone := false
var _made := Node3D.new() ## Things added by the AI team.

func _ready() -> void:
	add_child(source)
	add_child(_made)
	spec = source.spec()
	if spec.is_empty():
		source.tell("error", {"why": "We could not read this game."})
		return
	if source.args.has("test"): # no screen: play the whole game at full speed and report
		_test.call_deferred()
		return
	_phone = DisplayServer.is_touchscreen_available()
	hud.touch = _phone
	_seed = randi()
	_build()
	if source.host:
		_fit()
		get_window().size_changed.connect(_fit)
		get_viewport().scaling_3d_scale = minf(1, (1.5 if _phone else 2.0) / get_window().content_scale_factor)
	source.command.connect(_told)
	source.tell("loading")

func _build() -> void:
	look = Look.make(spec.time, spec.weather)
	add_child(city)
	city.reach = clampf(look.far / 1500, .45, 1) * (.75 if _phone else 1.0)
	city.setup(spec, look, source)
	add_child(traffic)
	traffic.setup(city, roundi(spec.traffic.density * (30 if _phone else 55)))
	var bike: bool = spec.car.model in Vehicle.TWO_WHEELS
	add_child(vehicle)
	vehicle.setup(spec.car.model, Color(spec.car.color), bike and spec.mission.type == "delivery", look.lamp > 0)
	add_child(sound)
	sound.setup(spec.car.model == "bicycle")
	var over := CanvasLayer.new()
	add_child(over)
	over.add_child(hud)
	hud.accent = Color(spec.accent)
	hud.accent.ok_hsl_l = maxf(.68, hud.accent.ok_hsl_l)
	hud.credit = "Map data: © OpenStreetMap contributors, Overture Maps Foundation"
	cam.near = .3
	cam.far = 2600
	add_child(cam)
	var sun := DirectionalLight3D.new()
	sun.light_color = look.sun
	sun.light_energy = look.sun_power * .5
	sun.position = look.sun_at * 10
	add_child(sun)
	sun.look_at(Vector3.ZERO)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = look.fog
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = look.fog.lerp(Color.WHITE, .55)
	env.ambient_light_energy = look.ambient / PI
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var ball := SphereMesh.new()
	ball.radius = 2000
	ball.height = 4000
	ball.radial_segments = 24
	ball.rings = 12
	_sky = _prop(ball, city._shader("sky", {"low": look.fog, "high": look.sky}, -10))
	var tube := CylinderMesh.new()
	tube.top_radius = 6
	tube.bottom_radius = 6
	tube.height = 60
	tube.cap_top = false
	tube.cap_bottom = false
	var raised := SurfaceTool.new()
	raised.append_from(tube, 0, Transform3D(Basis.IDENTITY, Vector3(0, 30, 0)))
	_beam = _prop(raised.commit(), city._shader("beam", {"color": Hud.HAIL}, 6))
	var box := BoxMesh.new()
	box.size = Vector3(1, .8, 1)
	_crate = _prop(box, Vehicle.paint(Look.rgb(0xd9a066), .8, false))
	var guide := StandardMaterial3D.new()
	guide.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	guide.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	guide.albedo_color = Color(Hud.GO, .4)
	guide.cull_mode = BaseMaterial3D.CULL_DISABLED
	guide.render_priority = -5
	_prop(_line, guide)
	if spec.weather in ["rain", "snow"]: _weather(spec.weather == "snow")

func _prop(mesh: Mesh, mat: Material) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	n.mesh = mesh
	n.material_override = mat
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.extra_cull_margin = 16000
	add_child(n)
	return n

func _weather(snow: bool) -> void:
	var at := PackedVector3Array()
	var uv := PackedVector2Array()
	for i in (1400 if _phone else 2400):
		var p := Vector3(randf() * 44, randf() * 22, randf() * 44)
		at.append(p)
		uv.append(Vector2.ZERO)
		if not snow:
			at.append(p)
			uv.append(Vector2(1, 0))
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = at
	a[Mesh.ARRAY_TEX_UV] = uv
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_POINTS if snow else Mesh.PRIMITIVE_LINES, a)
	_rain = city._shader("snow" if snow else "rain", {"color": (Color.WHITE if snow else Look.rgb(0x9fb4d8)) * (.7 if spec.time == "night" else 1.0)}, 8)
	_prop(m, _rain)

func _told(what: String) -> void:
	match what:
		"play":
			if job.time > 0: _reset()
			mode = "play"
			sound.start()
		"bot":
			auto = true
			_told("play")
		"mute": sound.mute(true)
		"sound": sound.mute(false)

func _reset() -> void:
	_seed += 1
	job = Job.new(spec, city, traffic, _seed)
	driver = Driver.new()
	traffic.reset(job.car)
	Rules.start(spec, job, _made, vehicle, _seed)
	_behind = job.car.yaw
	_prev = Vector3(job.car.x, job.car.z, job.car.yaw)
	hud.job = job

func _process(dt: float) -> void:
	if spec.is_empty() or source.args.has("test"): return
	dt = minf(dt, .1)
	_clock += dt
	if mode == "load":
		_load()
		return
	if mode == "photo": return
	var c := job.car
	city.roads.focus = Vector2(c.x, c.z)
	city.stream(c.x, c.z)
	city.draw(3)
	city.roads.work(3)
	_spent += dt
	var input := hud.controls
	while _spent >= STEP:
		_spent -= STEP
		_prev = Vector3(c.x, c.z, c.yaw)
		if mode == "play":
			input = driver.drive(job, STEP) if auto else hud.read()
			job.step(STEP, input)
		else: traffic.step(STEP, c)
	var f := _spent / STEP
	_view(dt, lerpf(_prev.x, c.x, f), lerpf(_prev.y, c.z, f), lerp_angle(_prev.z, c.yaw, f))
	for s in job.sounds:
		sound.play(s)
		if s == "crash" or s == "bump": _shake = 1.0 if s == "crash" else .45
	job.sounds.clear()
	if mode == "play":
		sound.tick(c, input.throttle, dt)
		if job.over: _finish()
	hud.playing = mode == "play"
	hud.cam_yaw = _behind
	hud.refresh(dt)
	_tune(dt)

## Wait for the streets and buildings around the start.
func _load() -> void:
	var at := city.to_world(spec.start.lat, spec.start.lon)
	city.roads.focus = at
	var missing := city.stream(at.x, at.y)
	_need = maxi(_need, missing)
	city.roads.work(12)
	var todo := city.draw(12)
	source.tell("progress", {"part": clampf((1 - float(missing) / _need) * .8 + (.2 if todo == 0 else 0.0), 0, 1)})
	if missing > 0 or todo > 200 or not city.roads.ready: return
	_reset()
	if source.args.has("photo"):
		mode = "photo"
		_photo()
		return
	mode = "start"
	if source.args.has("bot"): _told("bot")
	source.tell("ready")

func _finish() -> void:
	mode = "over"
	sound.quiet()
	await get_tree().create_timer(1.1).timeout
	mode = "end"
	source.tell("end", {"won": job.phase == Job.WON, "money": job.cash(job.money), "goal": job.cash(int(job.m.target)), "left": ceili(job.left), "km": job.metres / 1000, "top": roundi(job.top * 3.6), "crashes": job.crashes})

func _view(dt: float, x: float, z: float, yaw: float) -> void:
	var c := job.car
	vehicle.pose(c, x, z, yaw)
	traffic.draw()
	if mode == "play" or mode == "over":
		var v := Vector2(c.vx, c.vz).length()
		var back := Car.yaw_of(c.vx, c.vz) if c.speed > 3 else yaw
		_behind += angle_difference(_behind, back) * (1 - exp(-dt * 5.5))
		_shake = maxf(0, _shake - dt * 2.6)
		var want := (4.9 if vehicle.bike else 6.6) + v * .055
		var d := 2.6
		while d < want: # stay out of buildings
			if city.wall(x + sin(_behind) * d, z + cos(_behind) * d, .5).z > 0:
				want = maxf(2.6, d - .5)
				break
			d += .9
		_gap += (want - _gap) * (1 - exp(-dt * (14 if want < _gap else 3)))
		cam.position = Vector3(x + sin(_behind) * _gap + sin(_clock * 71) * _shake * .16, 2.75 + (6.6 - minf(6.6, _gap)) * .35 + sin(_clock * 83) * _shake * .1, z + cos(_behind) * _gap)
		cam.look_at(Vector3(x - sin(_behind) * 6, 1.35, z - cos(_behind) * 6))
	else:
		var a := yaw + _clock * .1 + .6
		var wide := hud.size.x > hud.size.y * 1.2
		cam.position = Vector3(x + sin(a) * 7.5, 1.9, z + cos(a) * 7.5)
		cam.look_at(Vector3(x + (cos(a) * -2.6 if wide else 0.0), 1.5 if wide else .2, z - (sin(a) * -2.6 if wide else 0.0)))
	cam.fov = 74.0 if hud.size.x < hud.size.y else 60.0
	_sky.position = cam.position
	city.scatter(x, z, get_viewport().get_visible_rect().size.y * get_window().content_scale_factor)
	var show := mode == "play"
	_beam.visible = show
	_beam.position = Vector3(job.tx, 0, job.tz)
	_beam.material_override.set_shader_parameter("color", Hud.HAIL if job.phase == Job.PICKUP else Hud.GO)
	_crate.visible = show and job.phase == Job.PICKUP
	_crate.position = Vector3(job.tx, 1 + sin(_clock * 3) * .15, job.tz)
	_crate.rotation.y = _clock
	_route(show)
	if _rain:
		_rain.set_shader_parameter("clock", fmod(_clock, 1000))
		_rain.set_shader_parameter("eye", cam.position)
		_rain.set_shader_parameter("drift", Vector3(c.vx, 0, c.vz))

## Paint the way to go on the road.
func _route(show: bool) -> void:
	_line.clear_surfaces()
	var p := job.path
	if not show or p == null: return
	var at := PackedVector3Array()
	for i in range(maxi(0, p.s.bsearch(job.along - 30)), p.x.size()):
		if p.s[i] > job.along + 700: break
		var a := maxi(0, i - 1)
		var b := mini(p.x.size() - 1, i + 1)
		var n := Vector2(p.x[b] - p.x[a], p.z[b] - p.z[a]).normalized() * 1.1
		at.append(Vector3(p.x[i] - n.y, .03, p.z[i] + n.x))
		at.append(Vector3(p.x[i] + n.y, .03, p.z[i] - n.x))
	if at.size() < 4: return
	_line.surface_begin(Mesh.PRIMITIVE_TRIANGLE_STRIP)
	for q in at: _line.surface_add_vertex(q)
	_line.surface_end()

## Follow the page's pixel size and keep clear of notches and rounded corners.
func _fit() -> void:
	var k := maxf(.5, float(source.host.scale()))
	if not is_equal_approx(get_window().content_scale_factor, k): get_window().content_scale_factor = k
	var edge: Variant = JSON.parse_string(str(source.host.edges()))
	if edge is Array:
		hud.offset_left = edge[0]
		hud.offset_top = edge[1]
		hud.offset_right = -edge[2]
		hud.offset_bottom = -edge[3]

## Trade sharpness for smoothness on slower devices.
func _tune(_dt: float) -> void:
	_frames += 1
	if _frames < 60: return
	_frames = 0
	_fps = Engine.get_frames_per_second()
	var v := get_viewport()
	_slow = _slow + 1 if _fps < 42 else 0
	var least := clampf(.6 / get_window().content_scale_factor, .25, .5)
	if _slow >= 2 and v.scaling_3d_scale > least * 1.1:
		_slow = 0
		v.scaling_3d_scale = maxf(least, v.scaling_3d_scale * .82)
	source.tell("fps", {"fps": _fps, "scale": v.scaling_3d_scale, "draws": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), "triangles": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)})

## The automatic test drive: can this game be won, and how long does it take? With --free the clock does not matter.
func _test() -> void:
	look = Look.make(spec.time, spec.weather)
	add_child(city)
	city.reach = .45
	city.setup(spec, look, source)
	add_child(traffic)
	traffic.setup(city, roundi(spec.traffic.density * 55))
	add_child(vehicle)
	var at := city.to_world(spec.start.lat, spec.start.lon)
	city.roads.focus = at
	while city.stream(at.x, at.y) > 0: await get_tree().process_frame
	city.roads.work(1e6)
	if source.args.has("free"): spec.mission.timeLimitSec = 900
	var seed_value := int(source.args.get("seed", "1"))
	job = Job.new(spec, city, traffic, seed_value)
	traffic.reset(job.car)
	Rules.start(spec, job, _made, vehicle, seed_value)
	var t0 := Time.get_ticks_msec()
	var worst := 0
	var things := 0
	while not job.over and job.time < 780:
		var s0 := Time.get_ticks_usec()
		for i in 20:
			job.step(STEP, driver.drive(job, STEP))
			job.sounds.clear()
		worst = maxi(worst, Time.get_ticks_usec() - s0)
		if source.args.has("log"): print("%.0fs %s %s %.0f m, %.1f km/h" % [job.time, job.target, "ok" if job.path and job.path.complete else "no route", job.to_go(), job.car.speed * 3.6])
		for n in job.notes: print("note: ", n.text)
		job.notes.clear()
		things = maxi(things, _made.get_child_count())
		city._build.clear()
		await _keep_up()
		city.roads.work(1e6)
	source.tell("tested", {"won": job.phase == Job.WON, "seconds": roundi(job.time), "money": job.money, "target": job.m.target, "marks": job.marks, "broken": Rules.broken, "things": things, "badges": job.badges, "km": snappedf(job.metres / 1000, .1), "crashes": job.crashes, "ms": Time.get_ticks_msec() - t0, "worst_third_of_a_second_ms": worst / 1000.0})
	get_tree().quit()

## Load whatever streets the vehicle has come near.
func _keep_up() -> void:
	city.roads.focus = Vector2(job.car.x, job.car.z)
	while city.stream(job.car.x, job.car.z) > 0: await get_tree().process_frame
	await get_tree().process_frame

## Drive a while and photograph the vehicle from the front when the street looks good: --photo=cover.jpg
func _photo() -> void:
	hud.visible = false
	var c := job.car
	var best := -99.0
	var shot: Image
	for part in 60:
		for i in 75:
			job.step(STEP, driver.drive(job, STEP))
			job.sounds.clear()
		await _keep_up()
		city.draw(1e6)
		city.roads.work(1e6)
		if job.over or (shot and part > 24): break
		if c.speed < 4: continue
		var f := 3.9 if vehicle.bike else 6.4
		var right := Vector2(-c.fz, c.fx)
		for side: float in [1.0, -1.0]:
			var eye := Vector2(c.x + c.fx * f, c.z + c.fz * f) + right * side * f * .42
			var score := 3.0
			for k in 9:
				var q := eye.lerp(Vector2(c.x, c.z), k / 9.0)
				if city.wall(q.x, q.y, .7).z > 0: score = -99
			for n in traffic.cars:
				if n.on and Vector2(n.x, n.z).distance_to(eye) < 5: score = -99
			for back in range(4, 60, 7):
				var q := Vector2(c.x - c.fx * back, c.z - c.fz * back)
				if city.wall(q.x, q.y, 2).z > 0: score -= .6
				for w: float in [-20, -14, -9, 9, 14, 20]:
					if city.wall(q.x + right.x * w, q.y + right.y * w, 3).z > 0: score += 1 / (1 + back / 40.0)
			if score <= best + .3: continue
			best = score
			_view(.001, c.x, c.z, c.yaw)
			_beam.visible = false
			_crate.visible = false
			_line.clear_surfaces()
			cam.fov = 48
			cam.position = Vector3(eye.x, 1.05 if vehicle.bike else .95, eye.y)
			cam.look_at(Vector3(c.x - right.x * side * .7, 1.4, c.z - right.y * side * .7))
			_sky.position = cam.position
			await RenderingServer.frame_post_draw
			await RenderingServer.frame_post_draw
			shot = get_viewport().get_texture().get_image()
	if shot: shot.save_jpg(source.args.photo, .82)
	source.tell("photo", {"taken": shot != null})
	get_tree().quit()
