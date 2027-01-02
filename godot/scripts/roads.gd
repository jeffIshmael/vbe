class_name Roads extends RefCounted
## The drivable streets of every loaded piece. A street or junction is one number: piece slot * BIG + its place in the piece.

const BIG := 65536
const SPEED: PackedFloat32Array = [20, 16, 15, 13, 11, 8, 7, 5] ## Usual speed by street class, in m/s. 0 is a motorway, 7 a lane.

class Spot: ## A point on a street.
	var street := 0
	var s := 0.0
	var dist := 1e9
	var x := 0.0
	var z := 0.0
	var dx := 0.0
	var dz := 0.0

class Path: ## A route along streets.
	var x := PackedFloat32Array()
	var z := PackedFloat32Array()
	var s := PackedFloat32Array()
	var length := 0.0
	var complete := false
	func at(d: float) -> Vector4: ## x, z, direction x, direction z
		var i := clampi(s.bsearch(d), 1, s.size() - 1)
		var l := s[i] - s[i - 1]
		if l <= 0: l = 1.0
		var t := clampf((d - s[i - 1]) / l, 0, 1)
		var ax := x[i] - x[i - 1]
		var az := z[i] - z[i - 1]
		return Vector4(x[i - 1] + ax * t, z[i - 1] + az * t, ax / l, az / l)
	func snap(px: float, pz: float, from: float, ahead := 90.0) -> Vector2: ## metres along, distance to the path
		var best := 1e18
		var out := from
		for i in range(maxi(1, s.bsearch(from - 25)), s.size()):
			if s[i - 1] > from + ahead: break
			var ax := x[i] - x[i - 1]
			var az := z[i] - z[i - 1]
			var l2 := maxf(ax * ax + az * az, 1e-6)
			var t := clampf(((px - x[i - 1]) * ax + (pz - z[i - 1]) * az) / l2, 0, 1)
			var ex := px - x[i - 1] - ax * t
			var ez := pz - z[i - 1] - az * t
			var d := ex * ex + ez * ez
			if d < best:
				best = d
				out = s[i - 1] + sqrt(l2) * t
		return Vector2(out, sqrt(best))

var size := 1.0 ## Width of one piece in metres.
var pieces: Dictionary[int, Piece] = {}
var grid: Dictionary[Vector2i, Piece] = {}
var _canon: Dictionary[int, int] = {} ## Junctions cut by a piece's edge, and the one number they share.
var _group: Dictionary[int, PackedInt64Array] = {}
var _border: Dictionary[Vector2i, PackedInt64Array] = {}

func add(p: Piece) -> void:
	pieces[p.slot] = p
	grid[Vector2i(p.ix, p.iz)] = p
	var half := size / 2 - .6
	var mine: Array[int] = []
	for i in p.junctions.size() / 2:
		var lx := p.junctions[i * 2]
		var lz := p.junctions[i * 2 + 1]
		if absf(lx) < half and absf(lz) < half: continue
		var key := p.slot * BIG + i
		var x := lx + p.cx
		var z := lz + p.cz
		var best := 2.6
		var twin := -1
		for a in range(-1, 2):
			for b in range(-1, 2):
				for o: int in _border.get(Vector2i(roundi(x / 4) + a, roundi(z / 4) + b), PackedInt64Array()):
					var q := junction(o)
					var d := q.distance_to(Vector2(x, z))
					if d < best:
						best = d
						twin = o
		if twin >= 0:
			var c: int = _canon.get(twin, twin)
			if not _group.has(c):
				_group[c] = PackedInt64Array([twin])
				_canon[twin] = c
			_group[c].append(key)
			_canon[key] = c
		mine.append(key)
	for key in mine:
		var q := junction(key)
		var c := Vector2i(roundi(q.x / 4), roundi(q.y / 4))
		if not _border.has(c): _border[c] = PackedInt64Array()
		_border[c].append(key)
	check()

func remove(p: Piece) -> void:
	pieces.erase(p.slot)
	grid.erase(Vector2i(p.ix, p.iz))
	for c: Vector2i in _border.keys():
		var keep := PackedInt64Array()
		for k in _border[c]:
			if k / BIG != p.slot: keep.append(k)
		if keep.is_empty(): _border.erase(c)
		else: _border[c] = keep
	for c: int in _group.keys():
		var keep := PackedInt64Array()
		for k in _group[c]:
			if k / BIG == p.slot: _canon.erase(k)
			else: keep.append(k)
		if keep.is_empty(): _group.erase(c)
		else: _group[c] = keep
	check()

func junction(key: int) -> Vector2:
	var p := pieces[key / BIG]
	var i := key % BIG
	return Vector2(p.junctions[i * 2] + p.cx, p.junctions[i * 2 + 1] + p.cz)

func alive(street: int) -> bool: return pieces.has(street / BIG)
func length(street: int) -> float: return pieces[street / BIG].dims[street % BIG * 2]
func width(street: int) -> float: return pieces[street / BIG].dims[street % BIG * 2 + 1]
func grade(street: int) -> int: return pieces[street / BIG].streets[street % BIG * 6 + 2]
func one_way(street: int) -> bool: return pieces[street / BIG].streets[street % BIG * 6 + 3] == 1
func is_open(street: int) -> bool: return pieces[street / BIG].open[street % BIG] == 1
## The junction at the start or end of a street.
func end(street: int, far: bool) -> int:
	var slot := street / BIG
	var k := slot * BIG + pieces[slot].streets[street % BIG * 6 + (5 if far else 4)]
	return _canon.get(k, k)
## Every street that meets at a junction.
func meeting(key: int) -> PackedInt64Array:
	var out := PackedInt64Array()
	var all: PackedInt64Array = _group[key] if _group.has(key) else PackedInt64Array([key])
	for k in all:
		var slot := k / BIG
		if not pieces.has(slot): continue
		var p := pieces[slot]
		var i := k % BIG
		for q in range(p.junction_first[i], p.junction_first[i + 1]): out.append(slot * BIG + p.junction_list[q])
	return out

## A point on a street: x, z, direction x, direction z.
func at(street: int, s: float) -> Vector4:
	var p := pieces[street / BIG]
	var i := street % BIG * 6
	var a := p.streets[i]
	var last := a + p.streets[i + 1] - 1
	var k := a + 1
	while k < last and p.points[k * 3 + 2] < s: k += 1
	var x := p.points[k * 3 - 3]
	var z := p.points[k * 3 - 2]
	var l := p.points[k * 3 + 2] - p.points[k * 3 - 1]
	if l <= 0: l = 1.0
	var t := clampf((s - p.points[k * 3 - 1]) / l, 0, 1)
	var dx := p.points[k * 3] - x
	var dz := p.points[k * 3 + 1] - z
	return Vector4(x + dx * t + p.cx, z + dz * t + p.cz, dx / l, dz / l)

## Streets that pass through the small squares around a point.
func near(x: float, z: float, r: float) -> PackedInt64Array:
	var out := PackedInt64Array()
	var seen := {}
	var c := size / Piece.ROAD_GRID
	for gz in range(floori((z - r) / c), floori((z + r) / c) + 1):
		for gx in range(floori((x - r) / c), floori((x + r) / c) + 1):
			var at2 := Vector2i(floori(float(gx) / Piece.ROAD_GRID), floori(float(gz) / Piece.ROAD_GRID))
			if not grid.has(at2): continue
			var p := grid[at2]
			var cell := (gz - at2.y * Piece.ROAD_GRID) * Piece.ROAD_GRID + gx - at2.x * Piece.ROAD_GRID
			for q in range(p.road_first[cell], p.road_first[cell + 1]):
				var id := p.slot * BIG + p.road_list[q]
				if not seen.has(id):
					seen[id] = true
					out.append(id)
	return out

## The closest point on the street network. Only streets that fit the limits count.
func snap(x: float, z: float, r := 100.0, only_open := false, low := 0, high := 9, least := 0.0) -> Spot:
	var best: Spot = null
	var best2 := 1e18
	for id in near(x, z, r):
		var p := pieces[id / BIG]
		var n := id % BIG
		var i := n * 6
		if only_open and p.open[n] == 0: continue
		if p.streets[i + 2] < low or p.streets[i + 2] > high or p.dims[n * 2] < least: continue
		var px := x - p.cx
		var pz := z - p.cz
		var a := p.streets[i]
		for k in range(a + 1, a + p.streets[i + 1]):
			var x0 := p.points[k * 3 - 3]
			var z0 := p.points[k * 3 - 2]
			var dx := p.points[k * 3] - x0
			var dz := p.points[k * 3 + 1] - z0
			var l2 := maxf(dx * dx + dz * dz, 1e-6)
			var t := clampf(((px - x0) * dx + (pz - z0) * dz) / l2, 0, 1)
			var ex := px - x0 - dx * t
			var ez := pz - z0 - dz * t
			var d := ex * ex + ez * ez
			if d < best2:
				best2 = d
				if best == null: best = Spot.new()
				var l := sqrt(l2)
				best.street = id
				best.s = p.points[k * 3 - 1] + l * t
				best.x = x0 + dx * t + p.cx
				best.z = z0 + dz * t + p.cz
				best.dx = dx / l
				best.dz = dz / l
	if best != null: best.dist = sqrt(best2)
	return best

## The quickest legal route. When the goal's piece is not loaded yet it gets as close as it can.
func route(from: Spot, tx: float, tz: float, goal: Spot, hx := 0.0, hz := 0.0) -> Path:
	var n_key := PackedInt64Array()
	var n_street := PackedInt64Array()
	var n_far := PackedByteArray()
	var n_prev := PackedInt32Array()
	var n_g := PackedFloat32Array()
	var n_f := PackedFloat32Array()
	var heap := PackedInt32Array()
	var done: Dictionary[int, float] = {}
	var best := -1
	var best_h := 1e18
	var final := -1
	var final_cost := 1e18
	# streets waiting to be added: street, towards its far end, cost so far, node before, where on the street it starts (-1 for its end)
	var dot := from.dx * hx + from.dz * hz
	var todo: Array = [[from.street, true, 6.0 if dot < -.3 else 0.0, -1, from.s]]
	if not one_way(from.street): todo.append([from.street, false, 6.0 if dot > .3 else 0.0, -1, from.s])
	for it in 30000:
		for t: Array in todo:
			var st: int = t[0]
			var far: bool = t[1]
			var g: float = t[2]
			var p := pieces[st / BIG]
			var i := st % BIG
			var l := p.dims[i * 2]
			var v := SPEED[p.streets[i * 6 + 2]]
			var s0: float = t[4] if t[4] >= 0 else (0.0 if far else l)
			if goal != null and goal.street == st and (goal.s >= s0 if far else goal.s <= s0):
				var c := g + absf(goal.s - s0) / v
				if c < final_cost:
					final_cost = c
					final = n_key.size()
					n_key.append(0); n_street.append(st); n_far.append(far); n_prev.append(t[3]); n_g.append(c); n_f.append(c)
			var key := end(st, far)
			var cost := g + absf((l if far else 0.0) - s0) / v + .6
			if done.get(key, 1e18) <= cost: continue
			var k := (p.streets[i * 6] + (p.streets[i * 6 + 1] - 1 if far else 0)) * 3
			var ex := p.points[k] + p.cx - tx
			var ez := p.points[k + 1] + p.cz - tz
			var f := cost + sqrt(ex * ex + ez * ez) / 15
			var id := n_key.size()
			n_key.append(key); n_street.append(st); n_far.append(far); n_prev.append(t[3]); n_g.append(cost); n_f.append(f)
			var h := heap.size()
			heap.append(id)
			while h > 0:
				var up := (h - 1) >> 1
				if n_f[heap[up]] <= f: break
				heap[h] = heap[up]
				h = up
			heap[h] = id
		todo.clear()
		if heap.is_empty(): break
		var n := heap[0]
		var tail := heap[heap.size() - 1]
		heap.resize(heap.size() - 1)
		if not heap.is_empty():
			var h := 0
			while true:
				var c := h * 2 + 1
				if c >= heap.size(): break
				if c + 1 < heap.size() and n_f[heap[c + 1]] < n_f[heap[c]]: c += 1
				if n_f[heap[c]] >= n_f[tail]: break
				heap[h] = heap[c]
				h = c
			heap[h] = tail
		var g := n_g[n]
		if g >= final_cost: break
		var key := n_key[n]
		if done.get(key, 1e18) <= g: continue
		done[key] = g
		if n_f[n] - g < best_h:
			best_h = n_f[n] - g
			best = n
		for st in meeting(key):
			if st == n_street[n] or not is_open(st): continue
			if end(st, false) == key: todo.append([st, true, g, n, -1.0])
			if end(st, true) == key and not one_way(st): todo.append([st, false, g, n, -1.0])
	var last := final if final >= 0 else best
	if last < 0: return null
	var chain := PackedInt32Array()
	var c := last
	while c >= 0:
		chain.append(c)
		c = n_prev[c]
	chain.reverse()
	var path := Path.new()
	path.x.append(from.x)
	path.z.append(from.z)
	for q in chain.size():
		var st := n_street[chain[q]]
		var far := n_far[chain[q]] == 1
		var p := pieces[st / BIG]
		var i := st % BIG * 6
		var l := p.dims[st % BIG * 2]
		var s0 := from.s if q == 0 else (0.0 if far else l)
		var s1 := goal.s if final >= 0 and q == chain.size() - 1 else (l if far else 0.0)
		var a := p.streets[i]
		var b := a + p.streets[i + 1] - 1
		for k: int in (range(a, b + 1) if far else range(b, a - 1, -1)):
			var s := p.points[k * 3 + 2]
			if (s > s0 and s < s1) if far else (s < s0 and s > s1):
				path.x.append(p.points[k * 3] + p.cx)
				path.z.append(p.points[k * 3 + 1] + p.cz)
		var e := at(st, s1)
		path.x.append(e.x)
		path.z.append(e.y)
	var total := 0.0
	path.s.append(0)
	for i in range(1, path.x.size()):
		total += Vector2(path.x[i] - path.x[i - 1], path.z[i] - path.z[i - 1]).length()
		path.s.append(total)
	path.length = total
	path.complete = final >= 0
	return path

# ---- Which streets are safe to send people down. Two searches, one along the traffic and one against it, find the streets
# that can both be reached and be left. It is spread over many frames because a city centre has tens of thousands of them.
var ready := true ## False while the search is running.
var _seeds: Array[int] = []
var _stage := 0
var _queue := PackedInt64Array()
var _head := 0
var _marks: Dictionary[int, int] = {}
var _best: Dictionary[int, int] = {}
var _best_n := 0
var _both := 0
var focus := Vector2.ZERO

func check() -> void:
	ready = false
	_seeds.clear()
	_best = {}
	_best_n = 0
	for r: float in [60.0, 250.0, 700.0]:
		for id in near(focus.x, focus.y, r):
			if grade(id) in range(1, 6) and _seeds.size() < 400: _seeds.append(id)
		if _seeds.size() > 12: break
	_stage = 0

func work(ms: float) -> void:
	if ready: return
	var until := Time.get_ticks_usec() + int(ms * 1000)
	while Time.get_ticks_usec() < until:
		if _stage == 0:
			var total := 0
			for p: Piece in pieces.values(): total += p.junctions.size() / 2
			if _seeds.is_empty() or _best_n > total * .3:
				_finish()
				return
			var id: int = _seeds.pop_at(_seeds.size() / 2)
			if _seeds.size() > 6: _seeds.resize(6)
			if _best.get(end(id, false), 0) == 3: continue
			_marks = {}
			_both = 0
			_queue = PackedInt64Array([end(id, false)])
			_marks[_queue[0]] = 1
			_head = 0
			_stage = 1
		for i in 60:
			if _head >= _queue.size():
				if _stage == 1:
					_queue = PackedInt64Array([_queue[0]])
					_marks[_queue[0]] = 3
					_both = 1
					_head = 0
					_stage = 2
				else:
					if _both > _best_n:
						_best_n = _both
						_best = _marks
					_stage = 0
				break
			var k := _queue[_head]
			_head += 1
			for st in meeting(k):
				var a := end(st, false)
				var b := end(st, true)
				var two := not one_way(st)
				var to := -1
				if a == k and (_stage == 1 or two): to = b
				elif b == k and (_stage == 2 or two): to = a
				if to < 0 or to == k: continue
				var m: int = _marks.get(to, 0)
				if m & _stage: continue
				if _stage == 2 and m == 1: _both += 1
				_marks[to] = m | _stage
				_queue.append(to)

func _finish() -> void:
	for p: Piece in pieces.values():
		for i in p.open.size():
			var st := p.slot * BIG + i
			p.open[i] = 1 if _best.get(end(st, false), 0) == 3 and _best.get(end(st, true), 0) == 3 else 0
	_best = {}
	_marks = {}
	ready = true
