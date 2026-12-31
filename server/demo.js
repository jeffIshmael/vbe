// The demo designer. Used while no AI key is set: plain word rules that fill in the same shapes the AI fills in.
import { cityInText, fold } from "./geo.js";

const has = (t, ...w) => w.some(x => new RegExp(`(^| )(${x})( |$)`).test(t));
const COLORS = { red: "#d9262e", crimson: "#a3142a", orange: "#f07a1a", yellow: "#f7c51d", gold: "#d9a514", green: "#1f9d55", lime: "#93d61e", teal: "#12a594", turquoise: "#23c4c0", blue: "#2466e0", navy: "#1b2c66", purple: "#7a3fe0", pink: "#ff5fa2", black: "#17181d", white: "#f3f4f6", silver: "#b9c0c9", grey: "#7d858f", gray: "#7d858f", brown: "#77502f" };
const FOOD = ["pizza", "pizzas", "sushi", "ramen", "burgers", "burger", "tacos", "flowers", "parcels", "packages", "mail", "medicine", "groceries", "coffee", "cakes", "cake", "ice cream", "food", "documents", "diamonds", "newspapers", "noodles", "bread", "chapati", "samosas", "kebabs", "croissants", "milk", "gifts", "presents"];
const OTHER = [["shoot|shooter|shooting|gun|guns|sniper|fps|war|soldier|army", "a shooting game", "escape"], ["zombie|zombies|monster|monsters|aliens?|dragon|dragons", "a monster game", "escape"], ["football|soccer|basketball|cricket|tennis|golf", "a sports match", "race"], ["chess|cards|puzzle|sudoku|quiz|trivia|tetris", "a puzzle or board game", "taxi"], ["plane|planes|fly|flying|flight|helicopter|jet|spaceship|space", "a flying game", "race"], ["platformer|jump|jumping|parkour|run|running", "a game on foot", "race"], ["build|builder|farm|farming|tycoon|simcity", "a building game", "delivery"], ["boat|boats|ship|submarine|sail", "a boat game", "race"]];

export function typeOf(t) {
  if (has(t, "escape", "getaway", "heist", "robbery", "robbers?", "fugitive", "outrun", "chased?", "on the run", "wanted", "flee", "hideouts?")) return "escape";
  if (has(t, "deliver[a-z]*", "courier", "parcels?", "packages?", "mail", "pizzas?", "drop off food")) return "delivery";
  if (has(t, "race", "races", "racing", "racer", "rivals?", "checkpoints?", "grand prix", "rally", "time trial", "sprint")) return "race";
  if (has(t, "taxi", "cab", "taxis", "cabbie", "matatu", "uber", "passengers?", "fares?", "tuk tuk", "rideshare", "chauffeur")) return "taxi";
  if (has(t, "police", "cops?")) return "escape"; return null;
}
const NAMES = { taxi: "a taxi game", delivery: "a delivery game", race: "a street race", escape: "a police getaway" };

export function brief(prompt) {
  const t = fold(prompt), cities = cityInText(prompt), type = typeOf(t), drives = type || has(t, "drive", "driving", "car", "cars", "van", "truck", "road", "streets?", "bikes?", "bicycles?", "cycling", "motorbikes?", "motorcycles?", "scooter", "boda"), odd = OTHER.find(([w]) => has(t, w)), where = cities[0] ? ` in ${cities[0].name}` : "";
  if (odd && !drives) return { supported: false, reason: `You asked for ${odd[1]}. Only driving games work so far.`, closest: `${NAMES[odd[2]].replace(/^a /, "A ")}${where}`, type: odd[2], cities, summary: "" };
  const kind = type ?? "delivery"; return { supported: true, reason: "", closest: "", type: kind, cities, summary: `${NAMES[kind].replace(/^a /, "A ")}${where}` };
}

export function design(prompt, type, city, places) {
  const t = fold(prompt), T = type; let seed = 0; for (const c of prompt) seed = (seed * 31 + c.charCodeAt(0)) >>> 0; const any = a => a[(seed = (seed * 1103515245 + 12345) >>> 0) % a.length];
  const time = has(t, "night", "midnight", "neon", "dark", "evening") ? "night" : has(t, "sunset", "dusk", "sunrise", "dawn", "golden hour", "twilight") ? "dusk" : has(t, "day", "daytime", "morning", "noon", "afternoon", "sunny", "sunshine") ? "day" : any(["night", "dusk", "day"]);
  const weather = has(t, "rain", "rainy", "raining", "storm", "stormy", "wet", "monsoon", "thunder") ? "rain" : has(t, "fog", "foggy", "mist", "misty") ? "fog" : has(t, "snow", "snowy", "winter", "blizzard", "ice", "icy") ? "snow" : "clear";
  const carModel = has(t, "bicycles?", "cycling", "cyclist", "cycle", "pedal") ? "bicycle" : has(t, "motorbikes?", "motorcycles?", "boda", "boda boda", "scooter", "moped", "okada") ? "motorbike" : has(t, "bikes?") ? (T === "delivery" ? "bicycle" : "motorbike") : has(t, "van", "minibus", "matatu", "truck", "bus") ? "van" : has(t, "tiny", "small car", "mini", "kei", "tuk tuk", "little car") ? "kei" : has(t, "ferrari", "lamborghini", "porsche", "sports?", "supercar", "sports car", "racer", "fast car", "mclaren", "bugatti", "muscle") ? "sports" : has(t, "sedan") ? "sedan" : { taxi: "taxi", delivery: "van", race: "sports", escape: "sedan" }[T];
  const near = Object.keys(COLORS).find(c => new RegExp(`(^| )${c}( [a-z]+)? (car|cab|taxi|van|ferrari|lamborghini|porsche|sedan|truck|sports|minibus|matatu|mini|supercar|bike|bicycle|motorbike|scooter)( |$)`).test(t)) ?? Object.keys(COLORS).find(c => has(t, c));
  const easy = has(t, "easy", "relaxed", "relaxing", "chill", "calm", "kids?", "simple", "casual"), hard = has(t, "hard", "difficult", "intense", "challenging", "tough"), brutal = has(t, "insane", "brutal", "impossible", "extreme", "hardcore");
  const mins = t.match(/(\d+) ?(minutes?|mins?|min)( |$)/), cop = has(t, "police", "cops?", "chased?", "wanted"), busy = has(t, "traffic", "busy", "rush hour", "crowded", "jam", "jams"), quiet = has(t, "empty", "quiet", "no traffic"), number = t.match(/(\d|one|two|three) (rivals?|opponents?|racers?)/), alone = has(t, "time trial", "alone", "no rivals", "solo");
  const cargo = FOOD.find(f => has(t, f)), c = city.name, W = { night: "Night", dusk: "Sunset", day: "Daylight" }[time], cap = s => s.replace(/(^| )\p{L}/gu, m => m.toUpperCase());
  const title = { taxi: [`${W} Taxi ${c}`, `${c} Cab Rush`, `Last Fare in ${c}`], delivery: [cargo ? `${cap(cargo)} Run ${c}` : `${c} Express`, `${c} Rush Order`, `Special Delivery ${c}`], race: [`${c} ${W} Sprint`, `${c} Street Kings`, `Redline ${c}`], escape: [`${c} Getaway`, `Lose Them in ${c}`, `Out of ${c}`] }[T];
  const sky = { rain: "in the rain", fog: "through the fog", snow: "in the snow", clear: { night: "after dark", dusk: "as the sun goes down", day: "in broad daylight" }[time] }[weather];
  const tagline = { taxi: `Pick up fares across ${c} ${sky}.${cop ? " The police are watching." : ""}`, delivery: `Rush ${cargo ?? "parcels"} across ${c} ${sky}.${cop ? " Don't let the police slow you down." : ""}`, race: `Race through the real streets of ${c} ${sky}.`, escape: `Get from hideout to hideout across ${c} ${sky}, with the police behind you.` }[T];
  const words = { taxi: [`${c} got where it was going, thanks to you.`, `The clock beat you. ${c} is still waving for a ride.`], delivery: ["Every order arrived on time.", "The clock beat you, and somebody is still waiting at the door."], race: [`Nobody in ${c} drives faster.`, "So close. Learn the corners and try again."], escape: ["You slipped away. They never found you.", `${c} was not big enough to hide in.`] }[T];
  const lvl = brutal ? 5 : hard ? 4 : easy ? 1 : 2;
  return {
    title: title.map(x => x.replace(/\s+/g, " ")).filter(x => x.length <= 40)[seed % 3] ?? title[0], tagline, type: T, time, weather, accent: near && !["black", "navy", "brown", "grey", "gray"].includes(near) ? COLORS[near] : { night: "#ffd22e", dusk: "#ff9a56", day: "#5fd0ff" }[time], carModel, carColor: near ? COLORS[near] : { taxi: "#f2b807", delivery: "#f3f4f6", race: "#d9262e", escape: "#23262d" }[T],
    speed: carModel === "sports" || has(t, "fast", "speed", "turbo") ? 5 : carModel === "van" || carModel === "kei" || has(t, "slow") ? 2 : 3, grip: has(t, "drift", "drifting", "slippery", "slide") ? 1 : weather === "snow" ? 2 : 3, traffic: busy ? 5 : quiet ? 1 : 3, police: T === "escape" ? (lvl > 3 ? 3 : 2) : cop ? 2 : 0, difficulty: lvl, minutes: mins ? Math.max(1, Math.min(8, +mins[1])) : 3,
    rivals: alone ? 0 : number ? ({ one: 1, two: 2, three: 3 }[number[1]] ?? Math.min(3, +number[1])) : 3, cargo: T === "delivery" ? cargo ?? "parcels" : "a passenger", placeIds: [], winText: words[0], loseText: words[1],
  };
}
