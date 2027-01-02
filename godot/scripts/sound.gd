class_name Sound extends Node
## Engine, tyres and short effects. The files are made by tools/sounds.py.

var _engine := AudioStreamPlayer.new()
var _skid := AudioStreamPlayer.new()
var _shots: Array[AudioStreamPlayer] = []
var _rev := 1.0
var _bike := false

func setup(bicycle: bool) -> void:
	_bike = bicycle
	for p: Array in [[_engine, "engine"], [_skid, "skid"]]:
		var s: AudioStreamWAV = load("res://sounds/%s.wav" % p[1]).duplicate()
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_end = s.data.size() / 2
		p[0].stream = s
		p[0].volume_db = -80
		add_child(p[0])
	for i in 4:
		var s := AudioStreamPlayer.new()
		s.volume_db = -8
		add_child(s)
		_shots.append(s)

func start() -> void:
	if not _bike and not _engine.playing: _engine.play()
	if not _skid.playing: _skid.play()

func mute(on: bool) -> void: AudioServer.set_bus_mute(0, on)

func quiet() -> void:
	_engine.volume_db = -80
	_skid.volume_db = -80

func play(name: String) -> void:
	for s in _shots:
		if s.playing: continue
		s.stream = load("res://sounds/%s.wav" % name)
		s.play()
		return

func tick(c: Car, throttle: float, dt: float) -> void:
	var v := absf(c.speed)
	var gear := minf(4, floorf(v / 9))
	_rev = lerpf(_rev, (48 + (v - gear * 9) / 9 * 62 + gear * 6 + throttle * 8) / 80, minf(1, dt * 14))
	_engine.pitch_scale = clampf(_rev, .4, 3)
	_engine.volume_db = linear_to_db(.1 + throttle * .09)
	_skid.volume_db = linear_to_db(clampf((c.slip - 2.2) * .07, .0001, .3))
