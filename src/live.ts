import { ShapeUtils, Vector2 } from "three";
import { json, layers } from "./overture";
import { ELEVATED, ONEWAY, type Raw } from "./tile";

type P = [number, number];
export const CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street"];
const WIDTH: Record<string, P> = { motorway: [11, 11], trunk: [18, 11], primary: [16, 10], secondary: [13, 8.5], tertiary: [9.5, 6.5], unclassified: [6.5, 5.5], residential: [6, 5], living_street: [5, 4.5] };
const GREEN = new Set(["park", "golf", "cemetery", "horticulture", "forest", "grass", "shrub", "wetland", "recreation", "managed", "protected"]);
const area2 = (r: P[]) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a; };

/** Keep the part of a ring inside the square -h..h. */
function clip(r: P[], h: number): P[] {
  for (const [ax, s] of [[0, -1], [0, 1], [1, -1], [1, 1]] as P[]) {
    const out: P[] = [], inside = (p: P) => p[ax] * s <= h; if (r.every(inside)) continue;
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], ia = inside(a), ib = inside(b); if (ia) out.push(a); if (ia !== ib) { const t = (h * s - a[ax]) / (b[ax] - a[ax]), q: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; q[ax] = h * s; out.push(q); } }
    r = out; if (r.length < 3) return [];
  }
  return r;
}
/** Drop repeated points and points on a straight line. */
function tidy(r: P[], tol: number): P[] {
  const o = r.map(p => [Math.round(p[0] * 4) / 4, Math.round(p[1] * 4) / 4] as P);
  for (let i = 0; i < o.length && o.length > 2;) { const a = o[(i + o.length - 1) % o.length], b = o[i], c = o[(i + 1) % o.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if ((b[0] === c[0] && b[1] === c[1]) || Math.abs(dx * (b[1] - a[1]) - dz * (b[0] - a[0])) <= tol * (l || 1)) o.splice(i, 1); else i++; }
  return o;
}
interface Road { cls: number; fl: number; w: number; p: P[] }

/** Cut one mapped road at the square's edges and at every junction on it. */
function pieces(line: P[], joints: P[], h: number): P[][] {
  const runs: P[][] = []; let run: P[] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]; let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
    for (const ax of [0, 1]) for (const s of [-1, 1]) { const v = d[ax] * s, w = h - a[ax] * s; if (v === 0) { if (w < 0) t1 = -1; } else if (v > 0) t1 = Math.min(t1, w / v); else t0 = Math.max(t0, w / v); }
    const at = (t: number): P => [a[0] + d[0] * t, a[1] + d[1] * t]; if (t0 >= t1) { if (run.length > 1) runs.push(run); run = []; continue; }
    if (!run.length || t0 > 0) { if (run.length > 1) runs.push(run); run = [at(t0)]; } run.push(t1 < 1 ? at(t1) : b); if (t1 < 1) { runs.push(run); run = []; }
  }
  if (run.length > 1) runs.push(run); const out: P[][] = [];
  for (const r of runs) {
    const cuts: { s: number; p: P }[] = [], S = [0]; for (let i = 1; i < r.length; i++) S.push(S[i - 1] + Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1])); const L = S[S.length - 1]; if (L < .4) continue;
    for (const j of joints) { let best = 2.5, s = -1; for (let i = 1; i < r.length; i++) { const dx = r[i][0] - r[i - 1][0], dz = r[i][1] - r[i - 1][1], l2 = dx * dx + dz * dz; if (!l2) continue; const t = Math.max(0, Math.min(1, ((j[0] - r[i - 1][0]) * dx + (j[1] - r[i - 1][1]) * dz) / l2)), q = Math.hypot(j[0] - r[i - 1][0] - dx * t, j[1] - r[i - 1][1] - dz * t); if (q < best) { best = q; s = S[i - 1] + Math.sqrt(l2) * t; } } if (s >= 0) cuts.push({ s, p: j }); }
    cuts.sort((a, b) => a.s - b.s); const all = [...(cuts[0]?.s < .4 ? [] : [{ s: 0, p: r[0] }]), ...cuts, ...(cuts.length && cuts[cuts.length - 1].s > L - .4 ? [] : [{ s: L, p: r[r.length - 1] }])];
    for (let i = 1; i < all.length; i++) { const a = all[i - 1], b = all[i]; if (b.s - a.s < .3) continue; out.push([a.p, ...r.filter((_, k) => S[k] > a.s + .3 && S[k] < b.s - .3), b.p]); }
  }
  return out;
}

export function roadsOf(l: Awaited<ReturnType<typeof layers>>, T: number): Road[] {
  const seg = l.segment, con = l.connector, out: Road[] = []; if (!seg) return out; const k = T / seg.extent, at = (p: { x: number; y: number }): P => [p.x * k - T / 2, p.y * k - T / 2], joint = new Map<string, P>();
  for (let i = 0; con && i < con.length; i++) { const f = con.feature(i); joint.set(String(f.properties.id), at(f.loadGeometry()[0][0])); }
  for (let i = 0; i < seg.length; i++) {
    const f = seg.feature(i), p = f.properties, name = String(p.class), cls = CLASSES.indexOf(name); if (p.subtype !== "road" || cls < 0) continue;
    const flags = new Set(json<{ values?: string[] }[]>(p.road_flags, []).flatMap(x => x.values ?? [])); if (["is_tunnel", "is_under_construction", "is_abandoned"].some(x => flags.has(x))) continue;
    let fl = 0, back = false; for (const x of json<{ access_type: string; when?: Record<string, unknown> }[]>(p.access_restrictions, [])) { const w = x.when ?? {}; if (x.access_type === "denied" && (w.heading === "backward" || w.heading === "forward") && !w.mode && !w.during && !w.vehicle) { fl |= ONEWAY; back = w.heading === "forward"; } }
    if (cls === 0 && flags.has("is_bridge")) fl |= ELEVATED;
    const js = json<{ connector_id: string }[]>(p.connectors, []).map(c => joint.get(c.connector_id)).filter(j => j) as P[];
    for (const g of f.loadGeometry()) for (const q of pieces(g.map(at), js, T / 2)) out.push({ cls, fl, w: WIDTH[name][fl & 1], p: back ? q.reverse() : q });
  }
  return out;
}

/** Download one map square and turn it into the plain arrays that buildTile() works from. */
export async function loadRaw(x: number, y: number, T: number): Promise<Raw> {
  const [tr, bl, base] = await Promise.all([layers("transportation", 14, x, y), layers("buildings", 14, x, y), layers("base", 12, x >> 2, y >> 2)]), H = T / 2;
  const roads = roadsOf(tr, T).sort((a, b) => b.cls - a.cls);

  // ---- a quick lookup of road pieces, used to keep buildings off the street
  const C = 40, near = new Map<number, number[][]>(), ck = (a: number, b: number) => (Math.floor(a / C) + 512) * 1024 + Math.floor(b / C) + 512;
  for (const r of roads) if (!(r.fl & ELEVATED)) for (let i = 1; i < r.p.length; i++) { const [a, b] = [r.p[i - 1], r.p[i]], s = [...a, ...b, r.w / 2], pad = r.w / 2 + 1; for (let u = Math.floor((Math.min(a[0], b[0]) - pad) / C); u <= Math.floor((Math.max(a[0], b[0]) + pad) / C); u++) for (let v = Math.floor((Math.min(a[1], b[1]) - pad) / C); v <= Math.floor((Math.max(a[1], b[1]) + pad) / C); v++) { const k = ck(u * C, v * C), o = near.get(k); if (o) o.push(s); else near.set(k, [s]); } }
  const crosses = (r: P[], s: number[]) => { const [ax, az, bx, bz] = s, o = (x1: number, z1: number, x2: number, z2: number, x3: number, z3: number) => (x2 - x1) * (z3 - z1) - (z2 - z1) * (x3 - x1); let inside = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [x1, z1] = r[j], [x2, z2] = r[i]; if ((z1 > az) !== (z2 > az) && ax < (x2 - x1) * (az - z1) / (z2 - z1) + x1) inside = !inside; if (o(ax, az, bx, bz, x1, z1) * o(ax, az, bx, bz, x2, z2) < 0 && o(x1, z1, x2, z2, ax, az) * o(x1, z1, x2, z2, bx, bz) < 0) return true; } return inside; };

  // ---- buildings
  type B = { r: P[]; h: number; seed: number; solid: boolean; area: number }; const B: B[] = [], b = bl.building, known = new Map<number, number[]>(), hk = (r: P[]) => Math.floor(r[0][0] / 300) * 100 + Math.floor(r[0][1] / 300);
  for (let i = 0; b && i < b.length; i++) {
    const f = b.feature(i), p = f.properties; if (p.is_underground === true || p.class === "roof" || p.class === "carport") continue; let seed = 7; for (const c of String(p.id)) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const h = +(p.height ?? 0) || (+(p.num_floors ?? 0) ? +p.num_floors! * 3.4 + 1 : 0);
    for (const g of f.loadGeometry()) {
      let r = g.slice(0, -1).map(q => [q.x * T / b.extent - H, q.y * T / b.extent - H] as P); if (area2(r) <= 28) continue; r = tidy(clip(r, H), .2); const area = area2(r) / 2; if (r.length < 3 || area < 14) continue;
      const cand = new Set<number[]>(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [u, v] of r) { x0 = Math.min(x0, u); x1 = Math.max(x1, u); z0 = Math.min(z0, v); z1 = Math.max(z1, v); } for (let u = Math.floor(x0 / C); u <= Math.floor(x1 / C); u++) for (let v = Math.floor(z0 / C); v <= Math.floor(z1 / C); v++) near.get(ck(u * C, v * C))?.forEach(s => cand.add(s));
      let solid = true; for (const s of cand) if (crosses(r, s)) { solid = false; break; } if (!solid && area < 2500) continue;
      if (solid) { let moved = false; for (const q of r) for (const [ax, az, bx, bz, w] of cand) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - az) * dz) / (dx * dx + dz * dz || 1))), ex = q[0] - ax - dx * t, ez = q[1] - az - dz * t, d = Math.hypot(ex, ez); if (d < w && d > .01) { q[0] += ex / d * (w - d); q[1] += ez / d * (w - d); moved = true; } } if (moved) { r = tidy(clip(r, H), .2); if (r.length < 3 || area2(r) < 20) continue; } }
      B.push({ r, h, seed, solid, area }); if (h > 0 && h < 60) { const k = hk(r), o = known.get(k); if (o) o.push(h); else known.set(k, [h]); }
    }
  }
  const mid = new Map([...known].map(([k, v]) => [k, v.sort((a, c) => a - c)[v.length >> 1]])), dens = new Map<number, number>(); for (const q of B) { const k = hk(q.r); dens.set(k, (dens.get(k) ?? 0) + q.area / 9e4); }
  const rnd = (s: number, n: number) => { const v = Math.sin(s % 9973 * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (const q of B) if (!q.h) { const k = hk(q.r), m = mid.get(k); let g = 4.5 + Math.sqrt(q.area) * .28 * (.6 + dens.get(k)!) - 1.6 * Math.log(1 - .97 * rnd(q.seed, 1)); if (m) g = .45 * g + .55 * m * (.7 + .6 * rnd(q.seed, 2)); q.h = Math.min(60, q.area < 60 ? Math.min(g, 9) : g); }

  // ---- water and parks
  const kinds: number[] = [], pN: number[] = [], pI: number[] = [], pv: number[] = [], pIdx: number[] = [], fx = (x & 3) - 0, fy = (y & 3) - 0;
  const poly = (name: string, kind: number, ok: (p: Record<string, unknown>) => boolean) => {
    const L = base[name]; for (let i = 0; L && i < L.length; i++) {
      const f = L.feature(i); if (f.type !== 3 || !ok(f.properties)) continue; const [X0, Y0, X1, Y1] = f.bbox!(), S = 4 / L.extent * T; if (X1 * S < fx * T || X0 * S > (fx + 1) * T || Y1 * S < fy * T || Y0 * S > (fy + 1) * T) continue;
      let cur: { o: P[]; h: P[][] } | null = null; const done: { o: P[]; h: P[][] }[] = [];
      for (const g of f.loadGeometry()) { const raw = g.slice(0, -1).map(q => [q.x * S - fx * T - H, q.y * S - fy * T - H] as P), outer = area2(raw) > 0, r = tidy(clip(raw, H), .4); if (outer) { cur = r.length > 2 && Math.abs(area2(r)) > 120 ? { o: r, h: [] } : null; if (cur) done.push(cur); } else if (cur && r.length > 2 && Math.abs(area2(r)) > 40) cur.h.push(r); }
      for (const { o, h } of done) { const v2 = (r: P[]) => r.map(q => new Vector2(...q)); const tri = ShapeUtils.triangulateShape(v2(o), h.map(v2)); const all = [o, ...h].flat(); if (!tri.length || all.length > 60000) continue; kinds.push(kind); pN.push(all.length); pI.push(tri.length * 3); for (const q of all) pv.push(q[0] * 4, q[1] * 4); for (const t of tri) pIdx.push(...t); }
    }
  };
  poly("land_cover", 1, p => p.subtype === "forest"); poly("land_use", 1, p => GREEN.has(String(p.subtype))); poly("land", 1, p => p.subtype === "forest"); poly("water", 0, p => !!p.subtype && p.class !== "swimming_pool" && p.subtype !== "wastewater" && p.class !== "wastewater");
  const flat = (a: P[][]) => { const o = new Int16Array(a.reduce((s, r) => s + r.length * 2, 0)); let i = 0; for (const r of a) for (const q of r) { o[i++] = Math.round(q[0] * 4); o[i++] = Math.round(q[1] * 4); } return o; };
  return {
    bN: Uint16Array.from(B, q => q.r.length), bH: Uint16Array.from(B, q => Math.max(12, Math.min(3600, q.h * 4))), bSeed: Uint8Array.from(B, q => q.seed % 127), bSolid: Uint8Array.from(B, q => +q.solid), bv: flat(B.map(q => q.r)),
    roads: { count: Uint16Array.from(roads, r => r.p.length), cls: Uint8Array.from(roads, r => r.cls), flags: Uint8Array.from(roads, r => r.fl), width: Uint8Array.from(roads, r => r.w * 10), xy: flat(roads.map(r => r.p)) },
    pKind: Uint8Array.from(kinds), pN: Uint32Array.from(pN), pI: Uint32Array.from(pI), pv: Int16Array.from(pv, Math.round), pIdx: Uint32Array.from(pIdx),
  };
}
