class_name Vehicle extends Node3D
## What the player drives or rides, built from the parts in res://models.

const TWO_WHEELS := ["bicycle", "motorbike"]
static var _parts := {}

var bike := false
var motor := false
var _body := Node3D.new()
var _wheels: Array[Node3D] = []
var _front: Node3D
var _legs: Array[Dictionary] = []

## One named part of a model file.
static func part(file: String, name: String) -> Mesh:
	var key := file + "/" + name
	if not _parts.has(key):
		var scene: Node = load("res://models/%s.glb" % file).instantiate()
		for c in scene.find_children("*", "MeshInstance3D", true, false): _parts[file + "/" + c.name] = c.mesh
		scene.free()
	return _parts[key]

static func paint(color: Color, rough := .5, vertex := true, glow := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.vertex_color_use_as_albedo = vertex
	m.roughness = rough
	if glow: m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return m

func setup(model: String, color: Color, box: bool, lights: bool) -> void:
	bike = model in TWO_WHEELS
	motor = model == "motorbike"
	add_child(_body)
	var tint := paint(color, .35)
	var plain := paint(Color.WHITE, .6)
	_put(_body, part(model, "body"), tint)
	if bike:
		_put(_body, part(model, "fixed"), plain)
		if box: _put(_body, part(model, "box"), tint)
		_front = _put(_body, part(model, "front"), plain)
		for z: float in ([-.72, .72] if motor else [-.54, .54]):
			var w := _put(_body, part(model, "wheel"), plain)
			w.position = Vector3(0, .34 if motor else .36, z)
			_wheels.append(w)
		for side: float in [-1, 1]:
			for lower in 2: _legs.append({"side": side, "lower": lower, "node": _put(_body, part(model, "shin" if lower else "thigh"), plain)})
	else:
		_put(_body, part(model, "lights"), paint(Color.WHITE, 1, true, true))
		var long := .92 if model == "kei" else 1.47
		var wide := .64 if model == "kei" else .8
		for z: float in [-long, long]:
			for side: float in [-1, 1]:
				var hub := Node3D.new()
				hub.position = Vector3(side * wide, .33, z)
				add_child(hub)
				_put(hub, part(model, "wheel"), plain)
				_wheels.append(hub)
	_flat(Vector2(1.5, 3) if bike else Vector2(3, 6), Vector3(0, .02, 0), 0, 1)
	if lights: _flat(Vector2(17, 34), Vector3(0, .03, -19), 1, 0)

func _put(to: Node3D, mesh: Mesh, mat: Material) -> MeshInstance3D:
	var n := MeshInstance3D.new()
	n.mesh = mesh
	n.material_override = mat
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	to.add_child(n)
	return n

func _flat(size: Vector2, at: Vector3, mode: int, order: int) -> void:
	var p := PlaneMesh.new()
	p.size = size
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/glow.gdshader")
	m.set_shader_parameter("mode", mode)
	m.render_priority = order
	_put(self, p, m).position = at

func pose(c: Car, x: float, z: float, yaw: float) -> void:
	position = Vector3(x, 0, z)
	rotation.y = yaw
	if not bike:
		_body.rotation = Vector3(c.pitch, 0, c.roll)
		for i in 4:
			_wheels[i].rotation.y = -c.steer * .45 if i < 2 else 0.0
			_wheels[i].get_child(0).rotation.x = -fmod(c.wheel, TAU)
		return
	_body.rotation = Vector3(c.pitch * .5, 0, -clampf(c.spin * Vector2(c.vx, c.vz).length() * .085, -.6, .6))
	_front.rotation.y = -c.steer * .15
	for w in _wheels: w.rotation.x = -fmod(c.wheel, TAU)
	var hip_y := (.82 if motor else .96) + .1
	for l in _legs:
		var side: float = l.side
		var a := c.wheel * .42 + (PI if side > 0 else 0.0)
		var foot := Vector3(side * .2, .32, .16) if motor else Vector3(side * .11, .32 + cos(a) * .16, .06 - sin(a) * .16)
		var hip := Vector3(side * .1, hip_y, .22)
		var reach := minf(.84, hip.distance_to(foot))
		var bend := sqrt(maxf(0, .43 * .43 - reach * reach / 4))
		var knee := (hip + foot) / 2 + Vector3(side * .04, bend * .45, -bend * .9)
		var from := knee if l.lower else hip
		var to := foot if l.lower else knee
		var v := to - from
		var node: MeshInstance3D = l.node
		node.transform = Transform3D(Basis(Quaternion(Vector3.UP, -v.normalized())) * Basis.from_scale(Vector3(1, v.length() + .04, 1)), (from + to) / 2)
