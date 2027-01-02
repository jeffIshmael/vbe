class_name Piece extends RefCounted
## One square of the real city, as packed by src/piece.ts. Positions are metres from the middle of the square.

const WALL_GRID := 96
const ROAD_GRID := 24

var slot := 0 ## Unique number of this piece while the game runs.
var ix := 0
var iz := 0
var cx := 0.0 ## Middle of the square in world metres.
var cz := 0.0
var node: Node3D ## What is drawn for this piece.

var walls: PackedFloat32Array
var wall_first: PackedInt32Array
var wall_list: PackedInt32Array
var streets: PackedInt32Array ## first point, points, class, one way, start junction, end junction
var dims: PackedFloat32Array ## length, width
var points: PackedFloat32Array ## x, z, metres so far
var road_first: PackedInt32Array
var road_list: PackedInt32Array
var junctions: PackedFloat32Array ## x, z
var junction_first: PackedInt32Array
var junction_list: PackedInt32Array
var open: PackedByteArray ## 1 for streets that belong to the network where everywhere can reach everywhere
var lamps: PackedFloat32Array
var trees: PackedFloat32Array

var _bytes: PackedByteArray
var _at := PackedInt32Array()

static func read(bytes: PackedByteArray) -> Piece:
	if bytes.size() < 8 or bytes.slice(0, 4).get_string_from_ascii() != "VBP1":
		return null
	var p := Piece.new()
	p._bytes = bytes
	var n := bytes.decode_u32(4)
	var at := 8 + n * 4
	for i in n:
		p._at.append(at)
		at += bytes.decode_u32(8 + i * 4)
	p._at.append(at)
	p.lamps = p.floats(15)
	p.trees = p.floats(16)
	p.walls = p.floats(17)
	p.wall_first = p.ints(18)
	p.wall_list = p.ints(19)
	p.streets = p.ints(20)
	p.dims = p.floats(21)
	p.points = p.floats(22)
	p.road_first = p.ints(23)
	p.road_list = p.ints(24)
	p.junctions = p.floats(25)
	p.junction_first = p.ints(26)
	p.junction_list = p.ints(27)
	p.open.resize(p.dims.size() / 2)
	return p

func block(i: int, from := 0, size := -1) -> PackedByteArray:
	var a := _at[i] + from
	return _bytes.slice(a, a + size if size >= 0 else _at[i + 1])

func floats(i: int) -> PackedFloat32Array: return block(i).to_float32_array()
func ints(i: int) -> PackedInt32Array: return block(i).to_int32_array()
func size_of(i: int) -> int: return _at[i + 1] - _at[i]
## The raw bytes are only needed until everything is on the graphics card.
func forget() -> void: _bytes = PackedByteArray()
