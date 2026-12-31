import { mx, my, N, toWorld, type City } from "./city";
import { roadsOf } from "./live";
import { json, layers } from "./overture";
import { ELEVATED } from "./tile";

export interface Found { name: string; kind: string; lat: number; lon: number }
export interface Scout { places: Found[]; km: number; roads: { cls: number; p: Float32Array }[] }
/** What makes a good stop, and how much people are likely to recognise it. */
const KINDS: Record<string, [string, number]> = {
  historic_site: ["landmark", 3], monument: ["monument", 4], landmark_and_historical_building: ["landmark", 4], museum: ["museum", 4], stadium_arena: ["stadium", 4], palace: ["palace", 5], castle: ["castle", 5], zoo: ["zoo", 4], aquarium: ["aquarium", 4], botanical_garden: ["garden", 3], amusement_park: ["amusement park", 4], theatre_venue: ["theatre", 2.5], opera_house: ["opera house", 4], public_plaza: ["square", 3.5], plaza: ["square", 3.5], train_station: ["station", 4], public_transit_facility_or_service: ["station", 2], bus_station: ["bus station", 2.5], bridge: ["bridge", 4],
  park: ["park", 2.5], national_park: ["park", 3], beach: ["beach", 3], shopping_mall: ["mall", 2.5], department_store: ["department store", 1.5], farmers_market: ["market", 2.5], market: ["market", 2.5], library: ["library", 2], college_university: ["university", 1.5], christian_place_of_worship: ["church", 1], muslim_place_of_worship: ["mosque", 1.5], hindu_place_of_worship: ["temple", 1.5], buddhist_place_of_worship: ["temple", 2], jewish_place_of_worship: ["synagogue", 1.5], government_office: ["public building", .5], courthouse: ["courthouse", 1], hospital: ["hospital", 1], hotel: ["hotel", .6], movie_theater: ["cinema", 1], casino: ["casino", 1.5], music_venue: ["music venue", 1], embassy: ["embassy", .3], fire_station: ["fire station", .8], art_gallery: ["gallery", 1.2], airport: ["airport", 2],
};
/** The same for named buildings and parks, whose names and positions come from OpenStreetMap and are more dependable. */
const BUILT: Record<string, [string, number]> = {
  "transportation/train_station": ["station", 5], transportation: ["station", 2], "entertainment/stadium": ["stadium", 5], entertainment: ["theatre", 4], "religious/cathedral": ["cathedral", 5], religious: ["place of worship", 3], "civic/government": ["government building", 3], "civic/library": ["library", 3], civic: ["public building", 2.5], "education/university": ["university", 2.5], "education/college": ["college", 2], education: ["school", .5],
  "medical/hospital": ["hospital", 2], medical: ["hospital", 1], "commercial/hotel": ["hotel", 2.5], "commercial/retail": ["shop", 3], "commercial/office": ["office tower", 2], commercial: ["building", 1.8], residential: ["residence", 0], outbuilding: ["", -9], service: ["", -9], industrial: ["factory", .5], "": ["building", 1.8],
  "park/": ["park", 4], "golf/": ["golf club", 2.5], "recreation/": ["sports ground", 3], "cemetery/": ["cemetery", 1], "horticulture/": ["garden", 2.5],
};
const WORDS: [RegExp, string, number][] = [[/\b(museum|musée|museo|museu|gallery)\b/i, "museum", 2], [/\b(market|marché|mercado|bazaa?r|souk|mall)\b/i, "market", 2], [/\b(palace|palais|palacio|castle|château|fort)\b/i, "palace", 2], [/\b(tower|torre|tour)\b/i, "tower", 1], [/\b(station|gare|terminal|terminus)\b/i, "station", 1.5], [/\b(mosque|masjid|cathedral|basilica|temple|mandir|synagogue)\b/i, "place of worship", 1], [/\b(theat(re|er)|cinema|opera|stadium|arena)\b/i, "venue", 1.5]];
const DULL = /\b(ltd|llc|inc|limited|atm|block|wing|phase|flats?|quarters|house \d+|hall \d+|prefab|hostels?|annexe?|parking|garage|toilets?|kitchen|laborator(y|ies)|reception|no\.? ?\d+|building \w{1,2}|school|clinic|dispensary|guard|police|starbucks|mcdonald'?s|kfc|works building)\b/i;
const tidyName = (s: string) => s.replace(/\s*[\(（|–—].*$/, "").replace(/\s+-\s+.*$/, "").replace(/\s+/g, " ").replace(/[.,;:]+$/, "").trim();

/** Look over a city before a game is designed: is there enough road, and which places are worth driving to? */
export async function scout(c: City): Promise<Scout> {
  const X = mx(c.lon), Y = my(c.lat), near = (r: number) => { const o: { x: number; y: number; d: number }[] = []; for (let x = Math.floor(X) - 1; x <= Math.floor(X) + 1; x++) for (let y = Math.floor(Y) - 1; y <= Math.floor(Y) + 1; y++) { const d = Math.hypot(Math.max(x - X, 0, X - x - 1), Math.max(y - Y, 0, Y - y - 1)) * c.tile; if (d <= r) o.push({ x, y, d }); } return o.sort((a, b) => a.d - b.d); };
  const roads: Scout["roads"] = []; let km = 0;
  const roadJob = Promise.all(near(1100).map(async t => { for (const r of roadsOf(await layers("transportation", 14, t.x, t.y), c.tile)) { const p = new Float32Array(r.p.length * 2); r.p.forEach((q, i) => { p[i * 2] = q[0] + (t.x - c.x0 + .5) * c.tile; p[i * 2 + 1] = q[1] + (t.y - c.y0 + .5) * c.tile; if (i && !(r.fl & ELEVATED)) km += Math.hypot(q[0] - r.p[i - 1][0], q[1] - r.p[i - 1][1]) / 1000; }); roads.push({ cls: r.cls, p }); } }));
  const all: (Found & { score: number; x: number; z: number })[] = [], seen = new Set<string>(), tiles = near(1300);
  const add = (p: Record<string, unknown>, kind: string, base: number, x: number, y: number, extra = 0) => {
    const names = json<{ primary?: string; common?: Record<string, string> | [string, string][] }>(p.names, {}), common = Array.isArray(names.common) ? Object.fromEntries(names.common) : names.common ?? {}, name = tidyName((common.en ?? names.primary ?? String(p["@name"] ?? "")).split(";")[0]);
    if (name.length < 4 || name.length > 34 || !/\p{L}{2}/u.test(name) || /https?:|www\.|[@#*!?]/i.test(name) || DULL.test(name)) return;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI, lon = x / N * 360 - 180, w = toWorld(c, lat, lon), d = Math.hypot(w.x - c.cx, w.z - c.cz); if (d > 2600) return; let up = 0; for (const [re, k, v] of WORDS) if (re.test(name)) { kind = k; up = v; break; }
    const latin = /^[\p{Script=Latin}\d\s.,'’&-]+$/u.test(name); all.push({ name, kind, lat, lon, x: w.x, z: w.z, score: base + up + extra + Math.min(4, Object.keys(common).length * .5) + (latin ? 2 : 0) + (p.wikidata ? 1.5 : 0) - d / 2500 - (name.split(" ").length > 4 ? 1 : 0) - (name === name.toUpperCase() ? 1 : 0) });
  };
  const named = async (t: { x: number; y: number }) => {
    const [bl, base] = await Promise.all([layers("buildings", 14, t.x, t.y), layers("base", 12, t.x >> 2, t.y >> 2)]);
    for (const [L, div] of [[bl.building, 1], [base.land_use, 4]] as const) for (let i = 0; L && i < L.length; i++) {
      const f = L.feature(i), p = f.properties; if (!p["@name"] && !p.names) continue; const sub = String(p.subtype ?? ""), k = div === 4 ? BUILT[sub + "/"] : BUILT[`${sub}/${p.class ?? ""}`] ?? BUILT[sub]; if (!k) continue; const [x0, y0, x1, y1] = f.bbox!(), ox = div === 4 ? (t.x >> 2) * 4 : t.x, oy = div === 4 ? (t.y >> 2) * 4 : t.y, s = div / L.extent; add(p, k[0], k[1], ox + (x0 + x1) / 2 * s, oy + (y0 + y1) / 2 * s, div === 1 ? Math.min(2, (x1 - x0) * (y1 - y0) * (c.tile / L.extent) ** 2 / 4000) : 0);
    }
  };
  const listed = async (t: { x: number; y: number }) => {
    const L = (await layers("places", 14, t.x, t.y)).place; if (!L) return;
    for (let i = 0; i < L.length; i++) { const f = L.feature(i), p = f.properties, k = KINDS[String(p.basic_category ?? "")]; if (!k || +(p.confidence ?? 0) < .75 || p.operating_status === "permanently_closed") continue; const q = f.loadGeometry()[0][0]; add(p, k[0], k[1] - 3, t.x + q.x / L.extent, t.y + q.y / L.extent); }
  };
  // named buildings and parks first; the noisier business listings only where the map is thin
  await Promise.all(tiles.slice(0, 4).map(named)); for (let i = 0; i < Math.min(2, tiles.length) && all.filter(a => a.score > 3).length < 14; i++) await listed(tiles[i]);
  await roadJob; const drive = roads.filter(r => r.cls > 0), places: typeof all = [];
  const ok = (x: number, z: number) => drive.some(r => { for (let i = 0; i < r.p.length; i += 2) if (Math.abs(r.p[i] - x) + Math.abs(r.p[i + 1] - z) < 170) return true; return false; });
  for (const a of all.sort((p, q) => q.score - p.score)) { const key = a.name.toLowerCase(); if (seen.has(key) || places.some(p => Math.hypot(p.x - a.x, p.z - a.z) < 200) || !ok(a.x, a.z)) continue; if (places.filter(p => p.kind === a.kind).length >= 6) continue; seen.add(key); places.push(a); if (places.length >= 26) break; }
  if (places.length < 8) for (const r of [...drive].sort((a, b) => a.cls - b.cls)) { // small towns: fall back to street corners
    const x = r.p[0], z = r.p[1]; if (places.some(p => Math.hypot(p.x - x, p.z - z) < 380) || Math.hypot(x - c.cx, z - c.cz) > 2200) continue; const y = z / c.tile + c.y0, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / N))) * 180 / Math.PI, lon = (x / c.tile + c.x0) / N * 360 - 180, dir = ["North", "East", "South", "West"][Math.abs(x - c.cx) > Math.abs(z - c.cz) ? (x > c.cx ? 1 : 3) : z > c.cz ? 2 : 0]; places.push({ name: `${dir} corner ${places.length + 1}`, kind: "street corner", lat, lon, x, z, score: 0 }); if (places.length >= 12) break;
  }
  return { places: places.map(({ name, kind, lat, lon }) => ({ name, kind, lat, lon })), km, roads };
}
