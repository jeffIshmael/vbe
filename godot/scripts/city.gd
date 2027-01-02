class_name City extends Node3D
## Loads the real city in pieces around the player, draws it, and answers questions about walls and streets.

const ORDER := {"land": -8, "walk": -7, "road": -6} ## Flat things are painted in this order, all at ground level.

var spec := {}
var look: Look
var source: Source
var roads := Roads.new()
var reach := 1.0 ## 1 is the full view distance. Slower devices use less.
var size := 1.0 ## Width of a piece in metres.
var left := true ## Traffic keeps to the left.
var centre := Vector2.ZERO
var x0 := 0
var y0 := 0
var buildings := 0
var _slot := 1
var _state := {} ## Vector2i -> Piece, or the time to ask again
var _build: Array[Dictionary] = [] ## Drawing work still to do, a little every frame.
var _mats := {}
var _trees: MultiMeshInstance3D
var _posts: MultiMeshInstance3D
var _ground: MeshInstance3D
var _seen := Vector2(1e9, 1e9)

const N := 16384.0 ## The map has N x N squares at the zoom level we use.
const RADIUS := 16000.0

func setup(s: Dictionary, l: Look, from: Source) -> void:
	spec = s
	look = l
	source = from
	left = s.city.driveSide == "left"
	var lat: float = s.city.lat
	size = 40075016.7 / N * cos(deg_to_rad(lat))
	x0 = floori(_mx(s.city.lon))
	y0 = floori(_my(lat))
	centre = to_world(lat, s.city.lon)
	roads.size = size
	source.piece.connect(_arrived)
	RenderingServer.global_shader_parameter_set("fog_color", l.fog)
	RenderingServer.global_shader_parameter_set("fog_far", l.far)
	_mats.walls = _shader("walls", {"wall": l.wall, "sun": l.sun, "sun_power": l.sun_power, "sun_at": l.sun_at.normalized(), "lit": l.lit})
	_mats.land = _shader("land", {"water": l.water, "grass": l.grass, "ground": l.ground}, ORDER.land)
	_mats.walk = _shader("road", {"road": l.road, "walk": l.walk, "lamps": l.lamp}, ORDER.walk)
	_mats.road = _shader("road", {"road": l.road, "walk": l.walk, "lamps": l.lamp}, ORDER.road)
	_mats.lamps = _shader("lamps", {"power": l.lamp}, 5)
	var deck := StandardMaterial3D.new()
	deck.vertex_color_use_as_albedo = true
	deck.cull_mode = BaseMaterial3D.CULL_DISABLED
	deck.emission_enabled = l.lit > 0
	deck.emission = Look.rgb(0x161a28)
	_mats.deck = deck
	var plane := PlaneMesh.new()
	plane.size = Vector2(6000, 6000)
	var arrays := plane.get_mesh_arrays()
	var uv := PackedVector2Array()
	uv.resize(4)
	uv.fill(Vector2(2, 0))
	arrays[Mesh.ARRAY_TEX_UV] = uv
	var flat := ArrayMesh.new()
	flat.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	_ground = MeshInstance3D.new()
	_ground.mesh = flat
	_ground.material_override = _shader("land", {"water": l.water, "grass": l.grass, "ground": l.ground}, -9)
	add_child(_ground)
	_trees = _many(Vehicle.part("tree", "tree"), 700, Vehicle.paint(l.tree, .9))
	var post := CylinderMesh.new()
	post.top_radius = .07
	post.bottom_radius = .12
	post.height = 7.2
	post.radial_segments = 5
	post.rings = 1
	_posts = _many(post, 500, Vehicle.paint(Look.rgb(0x59616e), .8, false))

func _shader(file: String, values: Dictionary, order := 0) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/%s.gdshader" % file)
	m.render_priority = order
	for k: String in values: m.set_shader_parameter(k, values[k])
	return m

func _many(mesh: Mesh, most: int, mat: Material) -> MultiMeshInstance3D:
	var m := MultiMesh.new()
	m.transform_format = MultiMesh.TRANSFORM_3D
	m.mesh = mesh
	m.instance_count = most
	m.visible_instance_count = 0
	var n := MultiMeshInstance3D.new()
	n.multimesh = m
	n.material_override = mat
	n.custom_aabb = AABB(Vector3(-1e5, -10, -1e5), Vector3(2e5, 100, 2e5))
	add_child(n)
	return n

static func _mx(lon: float) -> float: return (lon + 180) / 360 * N
static func _my(lat: float) -> float: return (1 - asinh(tan(deg_to_rad(lat))) / PI) / 2 * N
func to_world(lat: float, lon: float) -> Vector2: return Vector2((_mx(lon) - x0) * size, (_my(lat) - y0) * size)
func _gap(i: int, j: int, x: float, z: float) -> float: return Vector2(maxf(maxf(i * size - x, 0), x - (i + 1) * size), maxf(maxf(j * size - z, 0), z - (j + 1) * size)).length()

## Ask for the pieces around a point and let go of the ones far behind. Returns how many of the closest are still missing.
func stream(x: float, z: float) -> int:
	var far := 1500 * reach + 200
	var n := ceili(far / size)
	var cx := floori(x / size)
	var cz := floori(z / size)
	var missing := 0
	var want := []
	for i in range(cx - n, cx + n + 1):
		for j in range(cz - n, cz + n + 1):
			if _gap(i, j, centre.x, centre.y) > RADIUS: continue
			var d := _gap(i, j, x, z)
			if d > far: continue
			var s: Variant = _state.get(Vector2i(i, j))
			if d < 450 and not s is Piece: missing += 1
			if s == null or (s is int and Time.get_ticks_msec() > s): want.append([d, i, j])
	want.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	for w: Array in want:
		_state[Vector2i(w[1], w[2])] = Time.get_ticks_msec() + 60000
		source.ask(w[1], w[2])
	for k: Vector2i in _state.keys():
		var p: Variant = _state[k]
		if p is Piece and _gap(k.x, k.y, x, z) > far + 900:
			_build = _build.filter(func(b: Dictionary) -> bool: return b.piece != p)
			p.node.queue_free()
			roads.remove(p)
			_state.erase(k)
	return missing

func _arrived(ix: int, iz: int, data: PackedByteArray) -> void:
	var k := Vector2i(ix, iz)
	if not _state.has(k) or _state[k] is Piece: return
	var p := Piece.read(data)
	if p == null:
		_state[k] = Time.get_ticks_msec() + 4000
		return
	p.slot = _slot
	_slot += 1
	p.ix = ix
	p.iz = iz
	p.cx = (ix + .5) * size
	p.cz = (iz + .5) * size
	p.node = Node3D.new()
	p.node.position = Vector3(p.cx, 0, p.cz)
	add_child(p.node)
	_state[k] = p
	roads.add(p)
	_seen.x = 1e9
	_build.append({"piece": p, "what": "flat"})
	var groups := p.ints(0)
	for g in groups.size() / 5: _build.append({"piece": p, "what": "walls", "g": groups.slice(g * 5, g * 5 + 5)})
	_build.append({"piece": p, "what": "done"})

## Put waiting meshes on the graphics card for a few milliseconds. Returns how many are left.
func draw(ms: float) -> int:
	var until := Time.get_ticks_usec() + int(ms * 1000)
	while not _build.is_empty() and Time.get_ticks_usec() < until:
		var b: Dictionary = _build.pop_front()
		var p: Piece = b.piece
		if b.what == "done": p.forget()
		elif b.what == "walls": _walls(p, b.g)
		else: _flat(p)
	return _build.size()

func _walls(p: Piece, g: PackedInt32Array) -> void:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = p.block(1, g[1] * 12, g[2] * 12).to_vector3_array()
	a[Mesh.ARRAY_CUSTOM0] = p.block(2, g[1] * 16, g[2] * 16).to_float32_array()
	a[Mesh.ARRAY_INDEX] = p.block(3, g[3] * 4, g[4] * 4).to_int32_array()
	var n := _mesh(p, a, "walls", true)
	if g[0] < 2:
		n.visibility_range_end = (950.0 if g[0] == 1 else 480.0) * reach
		n.visibility_range_end_margin = 30

func _flat(p: Piece) -> void:
	if p.size_of(6) > 0:
		var a := []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = p.block(4).to_vector3_array()
		a[Mesh.ARRAY_TEX_UV] = p.block(5).to_vector2_array()
		a[Mesh.ARRAY_INDEX] = p.ints(6)
		_mesh(p, a, "land")
	for k: Array in [["walk", 11], ["road", 10]]:
		if p.size_of(k[1]) == 0: continue
		var a := []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = p.block(7).to_vector3_array()
		a[Mesh.ARRAY_CUSTOM0] = p.floats(8)
		a[Mesh.ARRAY_TEX_UV] = p.block(9).to_vector2_array()
		a[Mesh.ARRAY_INDEX] = p.ints(k[1])
		_mesh(p, a, k[0], true)
	if p.size_of(14) > 0:
		var t := SurfaceTool.new()
		t.begin(Mesh.PRIMITIVE_TRIANGLES)
		var at := p.block(12).to_vector3_array()
		var col := p.block(13).to_color_array()
		for i in p.ints(14):
			t.set_color(col[i])
			t.add_vertex(at[i])
		t.generate_normals()
		var n := MeshInstance3D.new()
		n.mesh = t.commit()
		n.material_override = _mats.deck
		p.node.add_child(n)
	if look.lamp > 0 and p.lamps.size() > 0:
		var at := PackedVector3Array()
		for i in range(0, p.lamps.size(), 2): at.append(Vector3(p.lamps[i], 7.1, p.lamps[i + 1]))
		var a := []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = at
		_mesh(p, a, "lamps", false, Mesh.PRIMITIVE_POINTS)

func _mesh(p: Piece, a: Array, mat: String, custom := false, kind := Mesh.PRIMITIVE_TRIANGLES) -> MeshInstance3D:
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(kind, a, [], {}, Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT if custom else 0)
	var n := MeshInstance3D.new()
	n.mesh = m
	n.material_override = _mats[mat]
	n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.node.add_child(n)
	return n

## Keep trees and lamp posts near the camera, and the ground under it.
func scatter(x: float, z: float, tall: float) -> void:
	_ground.position = Vector3(x, 0, z)
	_mats.lamps.set_shader_parameter("tall", tall)
	if Vector2(x, z).distance_to(_seen) < 35: return
	_seen = Vector2(x, z)
	var a := 0
	var b := 0
	for p: Piece in roads.pieces.values():
		if _gap(p.ix, p.iz, x, z) > 270: continue
		var ox := x - p.cx
		var oz := z - p.cz
		for i in range(0, p.trees.size(), 3):
			if a >= 700: break
			if absf(p.trees[i] - ox) > 260 or absf(p.trees[i + 1] - oz) > 260: continue
			var s := p.trees[i + 2]
			_trees.multimesh.set_instance_transform(a, Transform3D(Basis(Vector3.UP, i).scaled(Vector3(s, s, s)), Vector3(p.trees[i] + p.cx, 0, p.trees[i + 1] + p.cz)))
			a += 1
		for i in range(0, p.lamps.size(), 2):
			if b >= 500: break
			if absf(p.lamps[i] - ox) > 230 or absf(p.lamps[i + 1] - oz) > 230: continue
			_posts.multimesh.set_instance_transform(b, Transform3D(Basis.IDENTITY, Vector3(p.lamps[i] + p.cx, 3.6, p.lamps[i + 1] + p.cz)))
			b += 1
	_trees.multimesh.visible_instance_count = a
	_posts.multimesh.visible_instance_count = b

## Push a circle out of the building wall it touches most. Returns the direction out and how deep it was, or zero depth.
func wall(x: float, z: float, r: float) -> Vector3:
	var out := Vector3.ZERO
	var c := size / Piece.WALL_GRID
	for gz in range(floori((z - r) / c), floori((z + r) / c) + 1):
		for gx in range(floori((x - r) / c), floori((x + r) / c) + 1):
			var at := Vector2i(floori(float(gx) / Piece.WALL_GRID), floori(float(gz) / Piece.WALL_GRID))
			if not roads.grid.has(at): continue
			var p := roads.grid[at]
			var cell := (gz - at.y * Piece.WALL_GRID) * Piece.WALL_GRID + gx - at.x * Piece.WALL_GRID
			var lx := x - p.cx
			var lz := z - p.cz
			for i in range(p.wall_first[cell], p.wall_first[cell + 1]):
				var k := p.wall_list[i] * 4
				var x1 := p.walls[k]
				var z1 := p.walls[k + 1]
				var dx := p.walls[k + 2] - x1
				var dz := p.walls[k + 3] - z1
				var l2 := dx * dx + dz * dz
				var s := clampf(((lx - x1) * dx + (lz - z1) * dz) / l2, 0, 1)
				var ex := lx - x1 - dx * s
				var ez := lz - z1 - dz * s
				var d2 := ex * ex + ez * ez
				if d2 > r * r * 1.96: continue
				var d := sqrt(d2)
				var l := sqrt(l2)
				var inside := (ex * dz - ez * dx) < 0
				if inside:
					if s == 0 or s == 1: continue
				elif d >= r: continue
				var depth := r + d if inside else r - d
				if out.z >= depth and out.z > 0: continue
				out = Vector3(dz / l, -dx / l, depth) if inside or d < .001 else Vector3(ex / d, ez / d, depth)
	return out
