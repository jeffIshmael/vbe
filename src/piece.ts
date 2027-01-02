import { ONEWAY, type Mesh, type TileData } from "./tile";

/**
 * A city piece: one map square packed as plain bytes, ready for the Godot game to put on the graphics card without doing any maths.
 * Layout: "VBP1", the number of blocks, the length of each block in bytes, then the blocks. Everything is little endian and padded to 4 bytes.
 * The reader is godot/scripts/piece.gd. Positions are metres from the middle of the square; x runs east and z runs south.
 */
export const WALL_GRID = 96, ROAD_GRID = 24; // squares per side in the two lookup grids
const key = (x: number, z: number) => Math.round(x * 4) * 1e6 + Math.round(z * 4);

export function packPiece(d: TileData, unit: number, size: number): ArrayBuffer {
  const out: ArrayBufferView[] = [], half = size / 2, put = (a: ArrayBufferView) => { out.push(a); };
  // 0-4: walls. A table of groups (mid height?, first vertex, vertices, first index, indices), then shared arrays
  const groups: { m: Mesh; kind: number }[] = [...(d.tall ? [{ m: d.tall, kind: 2 }] : []), ...d.cells.map(c => ({ m: c, kind: c.mid ? 1 : 0 }))], nV = groups.reduce((n, g) => n + g.m.pos.length / 4, 0), nI = groups.reduce((n, g) => n + g.m.idx.length, 0);
  const table = new Uint32Array(groups.length * 5), pos = new Float32Array(nV * 3), info = new Float32Array(nV * 4), idx = new Uint32Array(nI); let v = 0, i0 = 0;
  groups.forEach(({ m, kind }, g) => { const n = m.pos.length / 4; table.set([kind, v, n, i0, m.idx.length], g * 5); for (let k = 0; k < n; k++) { const o = (v + k) * 3, q = (v + k) * 4; for (let a = 0; a < 3; a++) pos[o + a] = m.pos[k * 4 + a] * unit; info[q] = m.nrm[k * 4 + 3]; info[q + 1] = m.pos[k * 4 + 3] * unit; info[q + 2] = m.nrm[k * 4] / 127; info[q + 3] = m.nrm[k * 4 + 2] / 127; } idx.set(m.idx, i0); v += n; i0 += m.idx.length; });
  put(table); put(pos); put(info); put(idx);
  // 4-6: water and parks
  const kinds = new Float32Array(d.polys.kind.length * 2); d.polys.kind.forEach((k, i) => kinds[i * 2] = k); put(d.polys.pos); put(kinds); put(d.polys.idx);
  // 7-11: road surface and pavements
  put(d.road.pos); put(d.road.a); put(d.road.b); put(d.road.idx); put(d.road.walkIdx);
  // 12-14: raised motorways, colours as red green blue alpha
  const dc = new Float32Array((d.deck?.col.length ?? 0) / 3 * 4); for (let i = 0; i < dc.length / 4; i++) dc.set([d.deck!.col[i * 3], d.deck!.col[i * 3 + 1], d.deck!.col[i * 3 + 2], 1], i * 4); put(d.deck?.pos ?? new Float32Array()); put(dc); put(d.deck?.idx ?? new Uint32Array());
  // 15-16: street lamps (x, z) and trees (x, z, size)
  put(d.lamps); put(d.trees);
  // 17-19: walls for collisions (x1, z1, x2, z2), and which ones are in each small square
  const walls: number[] = [], box = (n: number, g: number) => Math.max(0, Math.min(g - 1, Math.floor((n + half) / size * g))); for (let i = 0; i < d.segs.length; i += 4) if (d.segs[i] !== d.segs[i + 2] || d.segs[i + 1] !== d.segs[i + 3]) walls.push(d.segs[i] * unit, d.segs[i + 1] * unit, d.segs[i + 2] * unit, d.segs[i + 3] * unit);
  put(Float32Array.from(walls)); grid(WALL_GRID, walls.length / 4, (i, f) => { const [a, b, c, e] = walls.slice(i * 4, i * 4 + 4); for (let z = box(Math.min(b, e), WALL_GRID); z <= box(Math.max(b, e), WALL_GRID); z++) for (let x = box(Math.min(a, c), WALL_GRID); x <= box(Math.max(a, c), WALL_GRID); x++) f(z * WALL_GRID + x); });
  // 20-27: streets to drive on. Streets (first point, points, class, one way, start junction, end junction), lengths and widths, points (x, z, metres so far), street lookup, junctions
  const r = d.roads, street: number[] = [], dims: number[] = [], pts: number[] = [], ids = new Map<number, number>(), at: number[] = [], ends: number[][] = [];
  const node = (x: number, z: number) => { const k = key(x, z); let n = ids.get(k); if (n === undefined) { ids.set(k, n = ends.length); ends.push([]); at.push(x, z); } return n; };
  for (let i = 0, p = 0; i < r.count.length; p += r.count[i++]) {
    if (r.flags[i] & 2) continue; const n = r.count[i], first = pts.length / 3; let s = 0; for (let k = 0; k < n; k++) { const x = r.xy[(p + k) * 2] * unit, z = r.xy[(p + k) * 2 + 1] * unit, o = pts.length; if (k) s += Math.hypot(x - pts[o - 3], z - pts[o - 2]); pts.push(x, z, s); } if (s < .2) { pts.length = first * 3; continue; }
    const id = street.length / 6, a = node(pts[first * 3], pts[first * 3 + 1]), b = node(pts[pts.length - 3], pts[pts.length - 2]); street.push(first, n, r.cls[i], r.flags[i] & ONEWAY ? 1 : 0, a, b); dims.push(s, r.width[i] / 10); ends[a].push(id); if (b !== a) ends[b].push(id);
  }
  put(Int32Array.from(street)); put(Float32Array.from(dims)); put(Float32Array.from(pts));
  grid(ROAD_GRID, street.length / 6, (i, f) => { const first = street[i * 6], n = street[i * 6 + 1]; for (let k = first + 1; k < first + n; k++) { const x0 = pts[k * 3 - 3], z0 = pts[k * 3 - 2], x1 = pts[k * 3], z1 = pts[k * 3 + 1], m = Math.ceil((pts[k * 3 + 2] - pts[k * 3 - 1]) / 40) || 1; for (let q = 0; q <= m; q++) f(box(z0 + (z1 - z0) * q / m, ROAD_GRID) * ROAD_GRID + box(x0 + (x1 - x0) * q / m, ROAD_GRID)); } });
  put(Float32Array.from(at)); const start = new Int32Array(ends.length + 1); ends.forEach((e, i) => start[i + 1] = start[i] + e.length); put(start); put(Int32Array.from(ends.flat()));
  function grid(g: number, n: number, each: (i: number, f: (c: number) => void) => void) { const cells: Set<number>[] = Array.from({ length: g * g }, () => new Set()); for (let i = 0; i < n; i++) each(i, c => cells[c].add(i)); const first = new Int32Array(g * g + 1); cells.forEach((c, i) => first[i + 1] = first[i] + c.size); put(first); put(Int32Array.from(cells.flatMap(c => [...c]))); }

  const head = 8 + out.length * 4, total = out.reduce((n, a) => n + a.byteLength, head), all = new Uint8Array(total), view = new DataView(all.buffer); all.set([86, 66, 80, 49]); view.setUint32(4, out.length, true); let o = head;
  out.forEach((a, i) => { view.setUint32(8 + i * 4, a.byteLength, true); all.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += a.byteLength; }); return all.buffer;
}
