/**
 * The game spec: the contract between whoever designs a game (the AI, the demo rules or a person) and the engine.
 * Every setting has an allowed range, and nothing runs until validateSpec() returns no errors.
 * The server and the browser both use this file.
 */
export const TYPES = ["taxi", "delivery", "race", "escape"];
export const TIMES = ["day", "dusk", "night"];
export const WEATHER = ["clear", "rain", "fog", "snow"];
export const CARS = ["taxi", "sedan", "sports", "van", "kei", "bicycle", "motorbike"];

const RANGES = {
  "city.lat": [-85, 85], "city.lon": [-180, 180], "start.lat": [-85, 85], "start.lon": [-180, 180],
  "car.topSpeedKmh": [25, 260], "car.acceleration": [3, 14], "car.grip": [5, 16], "traffic.density": [0, 1],
  "police.cars": [0, 3], "police.startAfter": [0, 20], "police.fine": [0, 1e7], "police.topSpeedKmh": [20, 260],
  "mission.timeLimitSec": [30, 900], "mission.difficulty": [1, 5],
};
const MONEY = { "mission.target": [1, 1e8], "mission.bonusSec": [0, 90], "mission.baseFare": [0, 1e7], "mission.farePerKm": [0, 1e7], "mission.minKm": [.2, 5], "mission.maxKm": [.6, 9] };
const RACE = { "mission.rivals": [0, 3], "mission.rivalSpeedKmh": [15, 260] };
const CHOICES = { version: [2], time: TIMES, weather: WEATHER, "car.model": CARS, "mission.type": TYPES, "city.driveSide": ["left", "right"], tested: [true, false], madeBy: ["ai", "rules", "person"] };
const TEXT = { title: 40, tagline: 160, "city.name": 60, "city.country": 60, "mission.cargo": 30, winText: 120, loseText: 120 };

/**
 * Scripts written by the AI team. They run in a closed-off frame in the browser and a closed-off machine while testing.
 * These words are refused as well: they reach for files, the network, the page or the engine's own workings.
 */
export const PARTS = ["rules", "scenery"], MOST_CODE = 24000;
const CLOSED = /\b(JavaScript\w*|OS|Engine|ClassDB|ProjectSettings|Resource(Loader|Saver)|\w*FileAccess|DirAccess|ConfigFile|ZIP\w+|PCKPacker|HTTP\w+|WebSocket\w*|WebRTC\w*|TCP\w*|UDP\w*|TLS\w*|DTLS\w*|Stream(Peer|ed)\w*|PacketPeer\w*|ENet\w*|Multiplayer\w*|IP|Thread|Mutex|Semaphore|WorkerThreadPool|GDScript|Script|GDExtension\w*|Expression|DisplayServer|RenderingServer|RenderingDevice|PhysicsServer\w*|AudioServer|Performance|Marshalls|Crypto\w*|Callable|load|preload|class_name|call|callv|call_deferred|set_deferred|set_script|get_script|get_tree|get_node\w*|get_parent|get_window|get_viewport|find_child\w*|instance_from_id|str_to_var|bytes_to_var\w*|source|host|owner|await|duplicate_script)\b|@tool|@export|[$%][A-Za-z"]/;
export function codeProblems(code) {
  const err = []; if (code === undefined) return err; if (!code || typeof code !== "object" || Array.isArray(code)) return ["code must be an object"];
  for (const [k, v] of Object.entries(code)) {
    if (!PARTS.includes(k) || typeof v !== "string") { err.push(`code.${k} is not allowed`); continue; } if (!v.trim()) continue; if (v.length > MOST_CODE) err.push(`${k}: the script is longer than ${MOST_CODE} characters`);
    const bare = v.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g, m => m[0] === "#" ? "" : "0" + "\n".repeat(m.split("\n").length - 1));
    if (!/^\s*extends Rules\s*$/m.test(bare) || (bare.match(/\bextends\b/g) ?? []).length !== 1) err.push(`${k}: the script must start with "extends Rules" and have no other extends`);
    bare.split("\n").forEach((l, i) => { const m = l.match(CLOSED); if (m) err.push(`${k} line ${i + 1}: "${m[0]}" is not allowed. Use only the helpers of Rules`); if (/\bwhile\s*\(?\s*true\b/.test(l)) err.push(`${k} line ${i + 1}: an endless loop is not allowed`); });
  } return err;
}

/** Returns a list of problems. An empty list means the game can run. */
export function validateSpec(s) {
  const get = p => p.split(".").reduce((o, k) => o?.[k], s), err = [];
  const type = get("mission.type"), money = type === "taxi" || type === "delivery";
  for (const [p, [lo, hi]] of Object.entries({ ...RANGES, ...(money ? MONEY : {}), ...(type === "race" ? RACE : {}) })) { const v = get(p); if (typeof v !== "number" || !(v >= lo && v <= hi)) err.push(`${p} must be a number from ${lo} to ${hi}`); }
  for (const [p, c] of Object.entries(CHOICES)) if (!c.includes(get(p))) err.push(`${p} must be one of ${c.join(", ")}`);
  for (const [p, n] of Object.entries(TEXT)) { const v = get(p); if (typeof v !== "string" || !v.trim() || v.length > n) err.push(`${p} must be text of 1 to ${n} characters`); }
  for (const p of ["car.color", "accent"]) if (!/^#[0-9a-f]{6}$/i.test(get(p) ?? "")) err.push(`${p} must look like #ffcc00`);
  if (money && (typeof get("mission.currency") !== "string" || get("mission.currency").length > 5)) err.push("mission.currency must be text of up to 5 characters");
  if (money && get("mission.minKm") >= get("mission.maxKm")) err.push("mission.minKm must be below mission.maxKm");
  const pl = get("mission.places"), least = money ? 4 : 2;
  if (!Array.isArray(pl) || pl.length < least || pl.length > 40) err.push(`mission.places needs ${least} to 40 places`);
  else pl.forEach((p, i) => {
    if (typeof p?.name !== "string" || !p.name.trim() || p.name.length > 48 || !(Math.abs(p.lat) <= 85) || !(Math.abs(p.lon) <= 180)) err.push(`mission.places[${i}] needs a name, lat and lon`);
    else if (Math.hypot(p.lat - get("city.lat"), (p.lon - get("city.lon")) * Math.cos(p.lat * Math.PI / 180)) * 111.32 > 16) err.push(`mission.places[${i}] is more than 16 km from the city centre`);
  });
  if (s?.engine !== undefined && (s.engine !== "godot" || !money)) err.push("engine must be godot, for a taxi or delivery game");
  if (s?.help !== undefined && (!Array.isArray(s.help) || s.help.length > 4 || s.help.some(h => typeof h !== "string" || !h.trim() || h.length > 120))) err.push("help must be up to 4 lines of 1 to 120 characters");
  return [...err, ...codeProblems(s?.code)];
}
