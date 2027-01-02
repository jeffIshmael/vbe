class_name Hud extends Control
## Everything drawn over the game: the clock, money, next stop, map, speed, messages, touch controls and the Neon District mark.

const INK := Color(.11, .059, .122, .82)
const PAPER := Color(1, .957, .867)
const SOFT := Color(.925, .863, .824)
const GO := Color(.212, .878, .784)
const HAIL := Color(1, .373, .635)
const MARK := "Made with Neon District"

var job: Job
var accent := Color(.616, .722, 1)
var touch := false
var playing := false
var cam_yaw := 0.0
var credit := ""
var controls := Car.Controls.new()
var _title: Font = load("res://fonts/title.ttf")
var _text: Font = load("res://fonts/text.ttf")
var _map := Control.new()
var _map_due := 0.0
var _note := {}
var _note_left := 0.0
var _pads := {} ## name -> Rect2
var _fingers := {} ## finger -> pad name
var _w := 0.0
var _h := 0.0

func _ready() -> void:
	set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	mouse_filter = MOUSE_FILTER_IGNORE
	_map.clip_contents = true
	_map.mouse_filter = MOUSE_FILTER_IGNORE
	_map.draw.connect(_draw_map)
	add_child(_map)

func refresh(dt: float) -> void:
	_w = size.x
	_h = size.y
	if job and not job.notes.is_empty():
		_note = job.notes.pop_front()
		_note_left = 3
	_note_left -= dt
	var small := _w < 700 and _h > _w
	var side := 112.0 if touch else 176.0
	_map.visible = playing
	_map.size = Vector2(side, side)
	_map.position = Vector2(12, 12) if touch else Vector2(14, _h - side - 14)
	_map_due -= dt
	if _map_due < 0:
		_map_due = .1
		_map.queue_redraw()
	if touch:
		var b := 66.0 if small else 76.0
		var y := _h - 22
		_pads = {"left": Rect2(14, y - b, b, b), "right": Rect2(24 + b, y - b, b, b), "gas": Rect2(_w - 106, y - 92, 92, 92), "brake": Rect2(_w - 116 - b, y - b, b, b), "hand": Rect2(_w - 188 - b, y - 64, 62, 62) if _h < 350 else Rect2(_w - 92, y - 166, 62, 62)}
	queue_redraw()

func read() -> Car.Controls:
	var on := _fingers.values()
	var key := func(a: Key, b: Key) -> bool: return Input.is_physical_key_pressed(a) or Input.is_physical_key_pressed(b)
	controls.throttle = 1.0 if key.call(KEY_UP, KEY_W) or "gas" in on else 0.0
	controls.brake = 1.0 if key.call(KEY_DOWN, KEY_S) or "brake" in on else 0.0
	controls.steer = (1.0 if key.call(KEY_RIGHT, KEY_D) or "right" in on else 0.0) - (1.0 if key.call(KEY_LEFT, KEY_A) or "left" in on else 0.0)
	controls.hand = Input.is_physical_key_pressed(KEY_SPACE) or "hand" in on
	return controls

func _input(e: InputEvent) -> void:
	if e is InputEventScreenTouch or e is InputEventScreenDrag:
		touch = true
		if e is InputEventScreenTouch and not e.pressed:
			_fingers.erase(e.index)
			return
		var at: Vector2 = make_input_local(e).position
		_fingers.erase(e.index)
		for k: String in _pads:
			if _pads[k].grow(8).has_point(at): _fingers[e.index] = k

func _say(font: Font, at: Vector2, text: String, px: int, color: Color, align := HORIZONTAL_ALIGNMENT_LEFT) -> float:
	var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
	draw_string(font, at - Vector2(w if align == HORIZONTAL_ALIGNMENT_RIGHT else w / 2 if align == HORIZONTAL_ALIGNMENT_CENTER else 0.0, 0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, px, color)
	return w

func _fit(text: String, px: int, most: float) -> String:
	if _text.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x <= most: return text
	while text.length() > 1 and _text.get_string_size(text + "…", HORIZONTAL_ALIGNMENT_LEFT, -1, px).x > most: text = text.left(-1)
	return text.strip_edges() + "…"

func _panel(r: Rect2, color := INK) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = color
	s.set_corner_radius_all(14)
	draw_style_box(s, r)

func _draw() -> void:
	if not playing or job == null:
		_mark(Vector2(_w - 16, 30))
		return
	var small := _w < 700 and _h > _w
	# clock and money
	var secs := ceili(job.left)
	var money := job.cash(job.money)
	var goal := "of " + job.cash(int(job.m.target))
	var mw := maxf(150, 44 + _text.get_string_size(money, HORIZONTAL_ALIGNMENT_LEFT, -1, 18).x + _text.get_string_size(goal, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x)
	var r := Rect2(_w - mw - 14, 14, mw, 92)
	_panel(r)
	var x := r.end.x - 14
	_say(_title, Vector2(x, 50), "%d:%02d" % [secs / 60, secs % 60], 32, Color(1, .42, .478) if secs <= 20 else PAPER, HORIZONTAL_ALIGNMENT_RIGHT)
	var gw := _say(_text, Vector2(x, 76), goal, 14, SOFT, HORIZONTAL_ALIGNMENT_RIGHT)
	_say(_text, Vector2(x - gw - 6, 76), money, 18, accent, HORIZONTAL_ALIGNMENT_RIGHT)
	draw_rect(Rect2(r.position.x + 14, 88, mw - 28, 6), Color(1, 1, 1, .2))
	draw_rect(Rect2(r.position.x + 14, 88, (mw - 28) * clampf(float(job.money) / job.m.target, 0, 1), 6), accent)
	# next stop
	var gone := job.to_go()
	var what: String = ("Pick up" if job.m.type == "taxi" else "Collect") if job.phase == Job.PICKUP else ("Drop off at" if job.m.type == "taxi" else "Deliver to")
	var far := "%d m" % (roundi(gone / 10) * 10) if gone < 1000 else "%.1f km" % (gone / 1000)
	if gone < 45 and absf(job.car.speed) > 4.5: far = "Slow down and stop"
	var most := (_w - 24 if small else minf(440, _w * .42)) - 84
	var where := _fit(job.target, 18, most)
	var jw := 84 + maxf(_text.get_string_size(where, HORIZONTAL_ALIGNMENT_LEFT, -1, 18).x, _text.get_string_size(what + "  " + far, HORIZONTAL_ALIGNMENT_LEFT, -1, 15).x)
	var j := Rect2(12 if small else (_w - jw) / 2, 136.0 if small else 14.0, _w - 24 if small else jw, 66)
	_panel(j)
	draw_set_transform(j.position + Vector2(34, 33), -angle_difference(cam_yaw, job.guide()))
	draw_colored_polygon(PackedVector2Array([Vector2(0, -19), Vector2(14, 15), Vector2(0, 7)]), GO)
	draw_colored_polygon(PackedVector2Array([Vector2(0, -19), Vector2(0, 7), Vector2(-14, 15)]), GO.darkened(.18))
	draw_set_transform(Vector2.ZERO)
	_say(_text, j.position + Vector2(64, 26), what + "  " + far, 15, SOFT)
	_say(_text, j.position + Vector2(64, 50), where, 18, PAPER)
	# speed
	var kmh := str(roundi(absf(job.car.speed) * 3.6))
	var d := (Rect2(_w - 134, _h - 260, 120, 44) if small else Rect2(_w - (396 if _h < 350 else 324), _h - 66, 120, 44)) if touch else Rect2(_w - 164, _h - 78, 150, 64)
	_panel(d)
	var big := 26 if touch else 42
	var kw := _say(_text, d.end - Vector2(12, 15), "km/h", 15, SOFT, HORIZONTAL_ALIGNMENT_RIGHT)
	_say(_title, d.end - Vector2(kw + 18, 14), kmh, big, PAPER, HORIZONTAL_ALIGNMENT_RIGHT)
	# labels from the game's own rules
	var by := 236.0 if small else 168.0 if touch else 92.0
	var bx := 12.0 if touch else 14.0
	if not touch: by = 14
	for k: String in job.badges:
		var v := str(job.badges[k])
		var kw2 := _text.get_string_size(k, HORIZONTAL_ALIGNMENT_LEFT, -1, 14).x
		var vw := _text.get_string_size(v, HORIZONTAL_ALIGNMENT_LEFT, -1, 16).x
		_panel(Rect2(bx, by, kw2 + vw + 32, 32))
		_say(_text, Vector2(bx + 12, by + 21), k, 14, SOFT)
		_say(_text, Vector2(bx + 20 + kw2, by + 22), v, 16, accent)
		by += 38
	# message
	if _note_left > 0:
		var t := _fit(_note.text, 18, _w - 60)
		var w := _text.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 18).x + 32
		var y := _h * (.4 if small else .27)
		_panel(Rect2((_w - w) / 2, y, w, 44), {"good": Color(.043, .42, .369), "bad": Color(.765, .075, .173)}.get(_note.kind, INK))
		_say(_text, Vector2(_w / 2, y + 29), t, 18, PAPER, HORIZONTAL_ALIGNMENT_CENTER)
	if touch:
		for k: String in _pads:
			var p: Rect2 = _pads[k]
			var c := p.get_center()
			var on := k in _fingers.values()
			draw_circle(c, p.size.x / 2, PAPER if on else accent if k == "gas" else Color(INK, .62), true, -1, true)
			if k != "gas": draw_arc(c, p.size.x / 2 - 1, 0, TAU, 40, Color(PAPER, .6), 2, true)
			var col := Color(INK, 1) if on or k == "gas" else PAPER
			if k in ["left", "right"]:
				var s := -1.0 if k == "left" else 1.0
				draw_colored_polygon(PackedVector2Array([c + Vector2(s * 13, 0), c + Vector2(-s * 9, -15), c + Vector2(-s * 9, 15)]), col)
			else: _say(_text, c + Vector2(0, 6), {"gas": "Go", "brake": "Brake", "hand": "Drift"}[k], 20 if k == "gas" else 15, col, HORIZONTAL_ALIGNMENT_CENTER)
	else: _shade(Vector2(_w / 2, _h - 8), credit, 12, HORIZONTAL_ALIGNMENT_CENTER)
	_mark(Vector2(12, 142) if touch and not small else Vector2(12, 222) if small else Vector2(14, _h - 200), HORIZONTAL_ALIGNMENT_LEFT)

func _shade(at: Vector2, text: String, px: int, align: int) -> void:
	_say(_text, at + Vector2(0, 1), text, px, Color(0, 0, 0, .7), align)
	_say(_text, at, text, px, Color(1, .98, .95, .92), align)

## The Neon District mark. Every game made on the platform carries it.
func _mark(at: Vector2, align := HORIZONTAL_ALIGNMENT_RIGHT) -> void: _shade(at, MARK, 14, align)

func _draw_map() -> void:
	if job == null: return
	var side := _map.size.x
	var k := side / 460
	var car := job.car
	_map.draw_rect(Rect2(0, 0, side, side), Color(.11, .059, .122, .94))
	_map.draw_set_transform_matrix(Transform2D(car.yaw, Vector2(k, k), 0, Vector2(side / 2, side * .62)) * Transform2D(0, Vector2(-car.x, -car.z)))
	var minor := PackedVector2Array()
	var major := PackedVector2Array()
	var roads := job.city.roads
	for st in roads.near(car.x, car.z, 330):
		var p := roads.pieces[st / Roads.BIG]
		var i := st % Roads.BIG * 6
		var off := Vector2(p.cx, p.cz)
		var into := major if p.streets[i + 2] < 5 else minor
		for q in range(p.streets[i] + 1, p.streets[i] + p.streets[i + 1]):
			into.append(Vector2(p.points[q * 3 - 3], p.points[q * 3 - 2]) + off)
			into.append(Vector2(p.points[q * 3], p.points[q * 3 + 1]) + off)
	if not minor.is_empty(): _map.draw_multiline(minor, Color(.353, .227, .322), 5)
	if not major.is_empty(): _map.draw_multiline(major, Color(.69, .471, .549), 11)
	if job.path:
		var line := PackedVector2Array([Vector2(car.x, car.z)])
		for i in job.path.x.size():
			if job.path.s[i] > job.along and job.path.s[i] < job.along + 900: line.append(Vector2(job.path.x[i], job.path.z[i]))
		if line.size() > 1: _map.draw_polyline(line, GO, 10)
	var t := Vector2(job.tx - car.x, job.tz - car.z)
	var at := Vector2(car.x, car.z) + t.limit_length(195)
	_map.draw_circle(at, 17, Color.WHITE)
	_map.draw_circle(at, 13, HAIL if job.phase == Job.PICKUP else GO)
	_map.draw_set_transform(Vector2(side / 2, side * .62), 0, Vector2(k, k))
	_map.draw_colored_polygon(PackedVector2Array([Vector2(0, -24), Vector2(16, 17), Vector2(0, 9)]), accent)
	_map.draw_colored_polygon(PackedVector2Array([Vector2(0, -24), Vector2(0, 9), Vector2(-16, 17)]), accent)
	_map.draw_set_transform(Vector2.ZERO)
	_map.draw_rect(Rect2(1.5, 1.5, side - 3, side - 3), PAPER, false, 3)
