// A stand-in for OpenRouter, so the whole builder can be tried without a key or a bill: node tools/fake-ai.mjs [port]
// Its gameplay programmer makes a mistake the first time, to show that a broken script goes back and gets fixed. FAKE_BREAK=always never fixes it.
import { createServer } from "node:http";
const rules = `extends Rules
# Glowing tips on the route, and a combo that grows with every delivery.
var rings: Array[MeshInstance3D] = []
var combo := 1
var wait := 2.0
func setup() -> void:
	badge("Combo", "x1")
func tick(dt: float) -> void:
	wait -= dt
	if wait < 0.0 and loaded():
		wait = 5.0
		var n := shape("ring", Vector3(2.4, 2.4, 2.4), Color("#ffd22e"), ahead(70.0) + Vector3.UP * 1.2, true)
		n.rotation.x = PI / 2
		rings.append(n)
	for n: MeshInstance3D in rings.duplicate():
		var d := metres_to(n.position)
		if d < 3.0:
			add_money(5)
			play("cash")
			say("Tip collected", "good")
		if d < 3.0 or d > 160.0:
			rings.erase(n)
			remove(n)
func pay(fare: int) -> int:
	return fare * combo
func delivered(_fare: int) -> void:
	combo = mini(combo + 1, 3)
	badge("Combo", "x%d" % combo)
func crashed(hard: bool) -> void:
	if hard:
		combo = 1
		badge("Combo", "x1")
`, scenery = `extends Rules
# A flag on the vehicle and balloons over the streets.
func setup() -> void:
	fix_to_vehicle(shape("tube", Vector3(0.04, 1.4, 0.04), Color.WHITE), Vector3(0, 1.9, 0.9))
	fix_to_vehicle(shape("box", Vector3(0.03, 0.3, 0.5), Color("#36e0c8"), Vector3.ZERO, true), Vector3(0, 2.4, 1.15))
	for i in 10:
		var at := street(20.0, 220.0)
		if at != Vector3.INF:
			shape("ball", Vector3(2.0, 2.6, 2.0), Color.from_hsv(rng.randf(), 0.7, 1.0), at + Vector3.UP * (9.0 + i), true)
`;
const say = {
  plan: () => ({ summary: "Bring hot pizza across town and catch glowing tips on the way", design: "Sunny and cheerful, easy pace", gameplay: "Put glowing tip rings on the route while a pizza is on board. Each delivery in a row without a crash raises a combo that multiplies pay.", scenery: "Give the bicycle a small flag and float colourful balloons over the streets." }),
  design: () => ({ title: "Pizza Tip Dash", tagline: "Hot pizza, glowing tips and a combo to keep alive.", time: "day", weather: "clear", accent: "#ff9a56", carModel: "bicycle", carColor: "#f0502f", speed: 3, grip: 3, traffic: 3, difficulty: 2, minutes: 3, cargo: "hot pizza", placeIds: [1, 2, 3, 4, 5, 6, 7, 8], winText: "Every pizza arrived hot.", loseText: "The pizza went cold. Have another go." }),
  rules: c => ({ script: c.includes("It needs a change") && process.env.FAKE_BREAK !== "always" ? rules : rules.replace("add_money(5)", "add_cash(5)"), summary: "Catch glowing tips, and deliver without hard crashes to multiply your pay" }),
  scenery: () => ({ script: scenery, summary: "A flag on your bicycle and balloons over the streets" }),
  review: () => ({ approve: true, part: "none", change: "", note: "The tips, the combo and the balloons are all in." }),
  brief: () => ({ supported: true, reason: "", closest: "", type: "delivery", city: "Nairobi", country: "Kenya", summary: "Pizza by bicycle in Nairobi" }),
};
createServer(async (q, r) => { let t = ""; for await (const c of q) t += c; const b = JSON.parse(t), name = b.response_format.json_schema.name, out = say[name](b.messages.at(-1).content), want = b.response_format.json_schema.schema.required; for (const k of want) if (!(k in out)) console.error(`${name}: no "${k}"`); await new Promise(f => setTimeout(f, +process.env.FAKE_WAIT || 300)); r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify({ usage: { cost: { rules: .31, scenery: .22 }[name] ?? .04 }, choices: [{ message: { content: JSON.stringify(out) } }] })); }).listen(+(process.argv[2] ?? 8788), "127.0.0.1");
