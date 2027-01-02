import raw from "./cities.js";

const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const LEFT = new Set("AU BD BB BN BS BT BW CY DM FJ FK GB GD GG GY HK ID IE IM IN JE JM JP KE KI KN KY LC LK LS MO MS MT MU MV MW MY MZ NA NP NR NZ PG PK SB SC SG SH SR SZ TC TH TL TO TT TV TZ UG VC VG VI WS ZA ZM ZW".split(" "));
const country = new Intl.DisplayNames(["en"], { type: "region" });
let list, byName;
function load() {
  if (list) return; list = raw.split("\n").map(l => { const [name, cc, lat, lon, pop] = l.split("|"); return { name, cc, lat: +lat, lon: +lon, pop: +pop, key: fold(name) }; }); byName = new Map();
  for (const c of list) { const a = byName.get(c.key); if (a) a.push(c); else byName.set(c.key, [c]); }
}
const ALIAS = { "new york": "new york city", nyc: "new york city", manhattan: "manhattan", la: "los angeles", sf: "san francisco", bombay: "mumbai", munchen: "munich", roma: "rome", firenze: "florence", wien: "vienna", praha: "prague", "washington dc": "washington d c", peking: "beijing", saigon: "ho chi minh city", rio: "rio de janeiro" };
// GeoNames puts a few big cities' centre points far from the part people picture.
const CENTRE = { "tokyo|JP": [35.6785, 139.7665], "mumbai|IN": [18.9375, 72.8335], "sydney|AU": [-33.8708, 151.2073], "rio de janeiro|BR": [-22.9068, -43.1786], "istanbul|TR": [41.0256, 28.9744] };
const out = c => ({ name: c.name.replace(/ City$/, m => (c.key === "new york city" ? "" : m)), country: country.of(c.cc) ?? c.cc, cc: c.cc, lat: CENTRE[`${c.key}|${c.cc}`]?.[0] ?? c.lat, lon: CENTRE[`${c.key}|${c.cc}`]?.[1] ?? c.lon, driveSide: LEFT.has(c.cc) ? "left" : "right" });

/** Cities with this exact name, biggest first. A country name or code narrows it down. */
export function findCity(name, where = "") {
  load(); const k = fold(name ?? ""), hits = byName.get(ALIAS[k] ?? k) ?? byName.get(k) ?? [], w = fold(where ?? "");
  const inside = w ? hits.filter(c => fold(country.of(c.cc) ?? "") === w || c.cc.toLowerCase() === w) : []; return (inside.length ? inside : hits).map(out);
}
/** For the city box: names that start with what was typed. */
export function searchCities(q, n = 8) {
  load(); const [a, b = ""] = String(q).split(",").map(fold), k = ALIAS[a] ?? a; if (!k) return []; const r = [], seen = new Set();
  for (const c of list) { if (!c.key.startsWith(k) || (b && !fold(country.of(c.cc) ?? "").startsWith(b))) continue; const id = c.key + c.cc; if (seen.has(id)) continue; seen.add(id); r.push(c); if (r.length >= n * 3) break; }
  return r.sort((x, y) => (y.key === k) - (x.key === k) || y.pop - x.pop).slice(0, n).map(out);
}
/** Find a city mentioned in free text. Small towns share names with ordinary words, so those need a hint such as "in". */
export function cityInText(text) {
  load(); const words = [...text.matchAll(/[\p{L}\p{N}'’.-]+/gu)].map(m => m[0]); let best = null;
  for (let i = 0; i < words.length; i++) for (let n = Math.min(4, words.length - i); n > 0; n--) {
    const part = words.slice(i, i + n).join(" "), k = fold(part), hit = byName.get(ALIAS[k] ?? k)?.[0]; if (!hit || k.length < 3 && !ALIAS[k]) continue;
    const led = /^(in|through|around|across|near|downtown|central|at|to|from|of)$/i.test(words[i - 1] ?? ""), cap = /^\p{Lu}/u.test(part) && i > 0; const score = (led ? 3 : 0) + (cap ? 2 : 0) + n + Math.log10(hit.pop + 1);
    if (!(led || cap ? hit.pop >= (led && cap ? 5 : 40) : hit.pop >= 400)) continue; if (!best || score > best.score) best = { score, hit, next: words[i + n] ?? "", next2: words.slice(i + n, i + n + 2).join(" ") };
  }
  if (!best) return []; const near = findCity(best.hit.name, best.next2); const byC = findCity(best.hit.name, best.next); return byC.length && byC[0].cc !== out(best.hit).cc ? byC : near.length ? near : [out(best.hit)];
}
/** The best known city around a point: close by, and bigger places win over villages. The game then starts on the exact point. */
export function cityNear(lat, lon) {
  if (!(Math.abs(lat) <= 80) || !(Math.abs(lon) <= 180)) return null; load(); let best = null, low = 1e9;
  for (const c of list) { if (Math.abs(c.lat - lat) > .8) continue; let d = Math.abs(c.lon - lon); if (d > 180) d = 360 - d; const km = Math.hypot(c.lat - lat, d * Math.cos(lat * Math.PI / 180)) * 111.32; if (km > 60) continue; const s = km - 5 * Math.log10(c.pop + 1); if (s < low) { low = s; best = c; } }
  return best ? { ...out(best), lat, lon } : null;
}
/** Coordinates written in a prompt, such as "-1.2921, 36.8219" or "1.29° S, 36.82° E". */
export function pointInText(text) {
  const m = String(text).match(/(?<![\d.])([+-]?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?(?![\d.]|\p{L})/iu); if (!m) return null; const [, a, ns, b, ew] = m;
  if (!(ns && ew) && !(/\.\d{2}/.test(a) && /\.\d{2}/.test(b))) return null; // plain numbers such as "3, 20" are not a place
  const lat = ns ? Math.abs(a) * (/s/i.test(ns) ? -1 : 1) : +a, lon = ew ? Math.abs(b) * (/w/i.test(ew) ? -1 : 1) : +b; return Math.abs(lat) <= 80 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
const MAJOR = "Nairobi|KE,London|GB,New York City|US,Tokyo|JP,Lagos|NG,Paris|FR,Mumbai|IN,São Paulo|BR,Cairo|EG,Sydney|AU,Los Angeles|US,Mexico City|MX,Johannesburg|ZA,Istanbul|TR,Dubai|AE,Singapore|SG,Seoul|KR,Shanghai|CN,Beijing|CN,Bangkok|TH,Jakarta|ID,Delhi|IN,Moscow|RU,Berlin|DE,Madrid|ES,Rome|IT,Toronto|CA,Chicago|US,Buenos Aires|AR,Bogotá|CO,Lima|PE,Rio de Janeiro|BR,Cape Town|ZA,Accra|GH,Addis Ababa|ET,Kinshasa|CD,Casablanca|MA,Kampala|UG,Dar es Salaam|TZ,Riyadh|SA,Karachi|PK,Dhaka|BD,Manila|PH,Auckland|NZ,Melbourne|AU,San Francisco|US,Miami|US,Vancouver|CA,Stockholm|SE,Santiago|CL,Honolulu|US,Reykjavík|IS,Dakar|SN,Tashkent|UZ,Almaty|KZ,Perth|AU".split(",");
/** Well-known cities for the globe. */
export const majorCities = () => MAJOR.map(x => { const [n, cc] = x.split("|"); return findCity(n, cc)[0]; }).filter(Boolean);
export { fold };
