import { PMTiles } from "pmtiles";
import { VectorTile, type VectorTileLayer } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

// Overture publishes its map as open files that a browser can read piece by piece, so the game needs no map server.
// Only the two newest releases stay online, which is why the newest one is looked up instead of written down here.
const HOST = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com", KNOWN = "2026-12-16.0";
export type Theme = "buildings" | "transportation" | "base" | "places";
let release: Promise<string> | null = null; const files = new Map<Theme, Promise<PMTiles>>(), cache = new Map<string, Promise<Record<string, VectorTileLayer>>>();

function newest() {
  return release ??= fetch(`${HOST}/?list-type=2&prefix=tiles/&delimiter=/`).then(r => r.text()).then(t => [...t.matchAll(/<Prefix>tiles\/(\d{4}-\d\d-\d\d\.\d+)\/<\/Prefix>/g)].map(m => m[1]).sort().at(-1) ?? KNOWN).catch(() => KNOWN);
}
async function load(theme: Theme, z: number, x: number, y: number) {
  let f = files.get(theme); if (!f) files.set(theme, f = newest().then(r => new PMTiles(`${HOST}/tiles/${r}/${theme}.pmtiles`)));
  const d = await (await f).getZxy(z, x, y); return d ? new VectorTile(new PbfReader(new Uint8Array(d.data))).layers : {};
}
/** One map square, decoded. Tries again twice when the network drops it. */
export function layers(theme: Theme, z: number, x: number, y: number) {
  const k = `${theme}/${z}/${x}/${y}`; let p = cache.get(k); if (p) return p;
  p = load(theme, z, x, y).catch(() => new Promise(r => setTimeout(r, 500)).then(() => load(theme, z, x, y))).catch(() => new Promise(r => setTimeout(r, 1500)).then(() => load(theme, z, x, y)));
  cache.set(k, p); p.catch(() => cache.delete(k)); if (cache.size > 14) cache.delete(cache.keys().next().value!); return p;
}
export const json = <T>(v: unknown, or: T): T => { if (typeof v !== "string") return or; try { return JSON.parse(v) ?? or; } catch { return or; } };
