import { CARS, TIMES, TYPES, WEATHER, validateSpec } from "../shared/spec.js";

// What a short fare costs, in round local money. Only for flavour.
const MONEY = { JP: ["¥", 100], KE: ["KSh ", 20], US: ["$", 1], GB: ["£", 1], IN: ["₹", 20], NG: ["₦", 500], ZA: ["R", 10], TZ: ["TSh ", 500], UG: ["USh ", 1000], RW: ["RF ", 300], ET: ["Br ", 20], GH: ["GH₵", 5], EG: ["E£", 10], MA: ["DH ", 5], BR: ["R$", 5], MX: ["MX$", 10], AR: ["AR$", 500], CO: ["CO$", 1000], CN: ["¥", 5], KR: ["₩", 1000], HK: ["HK$", 5], TW: ["NT$", 20], TH: ["฿", 20], VN: ["₫", 10000], ID: ["Rp", 5000], PH: ["₱", 20], SG: ["S$", 1], MY: ["RM ", 2], AU: ["A$", 1], NZ: ["NZ$", 1], CA: ["C$", 1], CH: ["Fr ", 1], SE: ["kr ", 10], NO: ["kr ", 10], DK: ["kr ", 10], PL: ["zł ", 4], CZ: ["Kč ", 20], HU: ["Ft ", 300], TR: ["₺", 20], RU: ["₽", 50], UA: ["₴", 20], AE: ["AED ", 4], SA: ["SAR ", 4], QA: ["QR ", 4], IL: ["₪", 4], PK: ["Rs ", 100], BD: ["৳", 50], LK: ["Rs ", 200] };
const EURO = new Set("AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES ME".split(" "));
const clamp = (v, lo, hi, or) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : or; };
const pick = (v, list, or) => list.includes(v) ? v : or;
const text = (v, n, or) => { const t = String(v ?? "").replace(/\s+/g, " ").trim(); return t ? (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t) : or; };
const hex = (v, or) => /^#[0-9a-f]{6}$/i.test(v ?? "") ? v.toLowerCase() : or;
const km = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 111.32;

/** Clean the places the browser found on the map. They come from outside, so nothing about them is trusted. */
export function cleanPlaces(list, city) {
  if (!Array.isArray(list)) return []; const seen = new Set();
  return list.slice(0, 40).map((p, i) => ({ id: i + 1, name: text(p?.name, 48, ""), kind: text(p?.kind, 30, "place"), lat: Number(p?.lat), lon: Number(p?.lon) }))
    .filter(p => p.name && Number.isFinite(p.lat) && Number.isFinite(p.lon) && km(p, city) < 15 && !seen.has(p.name) && seen.add(p.name));
}
export function cleanCity(c) {
  const lat = Number(c?.lat), lon = Number(c?.lon); if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 80 || Math.abs(lon) > 180) return null;
  return { name: text(c.name, 60, "Your city"), country: text(c.country, 60, "Earth"), cc: /^[A-Z]{2}$/.test(c.cc) ? c.cc : "", lat, lon, driveSide: c.driveSide === "left" ? "left" : "right" };
}
/** Visit places one after another, always going to the closest one that is still a proper drive away. */
function route(places, start, budget, least) {
  const left = [...places], out = []; let at = start, far = 0;
  while (out.length < 10 && left.length && (far < budget || out.length < 3)) { left.sort((a, b) => km(at, a) - km(at, b)); let i = left.findIndex(p => km(at, p) >= least); if (i < 0) { if (out.length >= 2) break; i = left.length - 1; } far += km(at, left[i]); at = left.splice(i, 1)[0]; out.push(at); }
  return out;
}

/** Turn a design (from the AI or the demo rules, same shape) into a full game spec that is always within the engine's limits. */
export function buildSpec(d, city, places, madeBy) {
  const lvl = (v, or = 3) => Math.round(clamp(v, 1, 5, or)), type = pick(d.type, TYPES, "taxi"), hard = lvl(d.difficulty), speed = lvl(d.speed), grip = lvl(d.grip), minutes = clamp(d.minutes, 1, 8, 3), money = type === "taxi" || type === "delivery";
  const start = { lat: city.lat, lon: city.lon }, wanted = Array.isArray(d.placeIds) ? d.placeIds.map(i => places.find(p => p.id === i)).filter((p, i, a) => p && a.indexOf(p) === i) : [], model = pick(d.carModel, CARS, "sedan"), slow = model === "bicycle", top = slow ? 32 + speed * 4 : 95 + speed * 21;
  let police = Math.round(clamp(d.police, 0, 3, 0)); if (type === "escape") police = Math.max(1, police);
  let use; if (money) { use = [...wanted, ...places.filter(p => !wanted.includes(p))].slice(0, 24); } else {
    const far = minutes * (type === "race" ? .6 : .5) * (slow ? .62 : 1), least = type === "race" ? .4 : .5; use = route(wanted.length >= 3 ? wanted : places, start, far, least); if (use.length < 3) use = route(places, start, far, .3);
  }
  const mission = { type, difficulty: hard, timeLimitSec: Math.round(minutes * 60), places: use.map(({ name, lat, lon }) => ({ name, lat: +lat.toFixed(5), lon: +lon.toFixed(5) })), cargo: text(d.cargo, 30, type === "delivery" ? "parcels" : "a passenger") };
  if (money) {
    const [currency, unit] = MONEY[city.cc] ?? (EURO.has(city.cc) ? ["€", 1] : ["$", 1]), base = 8 * unit, per = 8 * unit, fare = base + per * 1.3; let target = fare * Math.max(2, minutes * (.45 + hard * .1)); const u = 10 ** Math.max(0, Math.floor(Math.log10(target)) - 1);
    Object.assign(mission, { currency, baseFare: base, farePerKm: per, target: Math.round(target / u) * u, bonusSec: 30 - hard * 4, minKm: .5, maxKm: slow ? 1 : 1.5 });
  }
  if (type === "race") Object.assign(mission, { rivals: Math.round(clamp(d.rivals, 0, 3, 3)), rivalSpeedKmh: Math.round(Math.min(46 + hard * 9, top * (.62 + hard * .06))) });
  const spec = {
    version: 2, title: text(d.title, 40, `${city.name} Drive`), tagline: text(d.tagline, 160, `A drive through ${city.name}.`), time: pick(d.time, TIMES, "day"), weather: pick(d.weather, WEATHER, "clear"), accent: hex(d.accent, "#ffd22e"),
    winText: text(d.winText, 120, "You did it."), loseText: text(d.loseText, 120, "Not this time. Have another go."), tested: false, madeBy,
    city: { name: city.name, country: city.country, lat: city.lat, lon: city.lon, driveSide: city.driveSide }, start,
    car: { model, color: hex(d.carColor, "#f2b807"), topSpeedKmh: top, acceleration: slow ? 4 + speed * .3 : (model === "motorbike" ? 7 : 5.6) + speed, grip: 7.5 + grip * 1.05 },
    traffic: { density: lvl(d.traffic) / 5 }, mission,
    police: { cars: police, startAfter: type === "escape" ? 0 : 1, fine: money ? Math.round(mission.baseFare * .8) : 0, topSpeedKmh: Math.round(Math.min(top * .82, 84 + hard * 11)) },
  };
  const bad = validateSpec(spec); if (bad.length) throw Object.assign(new Error("We could not find enough places to drive to in this city. Try a bigger one."), { status: 422, detail: bad }); return spec;
}
