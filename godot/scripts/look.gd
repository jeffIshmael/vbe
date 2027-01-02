class_name Look extends RefCounted
## Colours and light for each time of day, with the weather laid over it.

var sky := Color.BLACK
var fog := Color.BLACK
var ground := Color.BLACK
var grass := Color.BLACK
var water := Color.BLACK
var road := Color.BLACK
var walk := Color.BLACK
var tree := Color.BLACK
var ambient := 2.0
var sun := Color.WHITE
var sun_at := Vector3.UP
var sun_power := 1.0
var lit := 0.0 ## Windows and shop signs, 0 to 1.
var lamp := 0.0 ## Street lamps, 0 to 1.
var wall := Vector3.ONE
var far := 1500.0

const TIMES := {
	"night": [0x050a1c, 0x1c2547, 0x272b3b, 0x10281f, 0x0a1a3a, 0x1d202c, 0x343849, 0x2b5a45, 2.2, 0x8fa8ff, Vector3(-.5, .8, .3), .9, 1.0, 1.0, Vector3(.045, .052, .095), 1500.0],
	"dusk": [0x2b2a63, 0xe08a6d, 0x4a4456, 0x3a5540, 0x7a5f86, 0x3a3947, 0x6a6272, 0x4c6b46, 2.0, 0xffa36b, Vector3(-.8, .35, .1), 2.2, .7, .6, Vector3(.26, .19, .22), 1700.0],
	"day": [0x3f8fe0, 0xc4dcef, 0x9a9c98, 0x6fa054, 0x4c8fc0, 0x55585f, 0xb0aea8, 0x4e8a3e, 2.6, 0xfff1d6, Vector3(-.5, .8, .35), 2.4, 0.0, 0.0, Vector3(.62, .6, .56), 2000.0],
}

static func rgb(h: int) -> Color: return Color.hex((h << 8) | 255)

static func make(time: String, weather: String) -> Look:
	var t: Array = TIMES.get(time, TIMES.day)
	var l := Look.new()
	var i := 0
	for k: String in ["sky", "fog", "ground", "grass", "water", "road", "walk", "tree", "ambient", "sun", "sun_at", "sun_power", "lit", "lamp", "wall", "far"]:
		l.set(k, rgb(t[i]) if t[i] is int else t[i])
		i += 1
	if weather == "clear": return l
	var grey := rgb({"night": 0x1b2236, "dusk": 0x8d7a80}.get(time, 0xaab4bd))
	l.fog = l.fog.lerp(grey, .8)
	l.sky = l.sky.lerp(grey, .95 if weather == "fog" else .7)
	l.sun_power *= .35
	if time == "day":
		l.lit = .25
		l.lamp = .25
	match weather:
		"rain":
			l.far *= .6
			l.road = l.road.lerp(rgb(0x000814), .4)
			l.walk = l.walk.lerp(rgb(0x000814), .25)
			l.ambient *= .85
		"fog": l.far *= .32
		"snow":
			var w := rgb(0x5c6684 if time == "night" else 0xe6ebf2)
			l.far *= .55
			l.ground = l.ground.lerp(w, .85)
			l.grass = l.grass.lerp(w, .9)
			l.walk = l.walk.lerp(w, .8)
			l.road = l.road.lerp(w, .22)
			l.tree = l.tree.lerp(w, .55)
	return l
