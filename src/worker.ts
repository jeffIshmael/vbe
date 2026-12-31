import { ShapeUtils, Vector2 } from "three";
import { buildTile } from "./tile";
import { loadRaw } from "./live";
import { scout } from "./scout";
import type { City } from "./city";

type Job = { id: string; x: number; y: number; unit: number; tile: number } | { id: string; scout: City };
const tri = (ring: number[][]) => ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), []);
const post = (m: unknown, move: ArrayBuffer[] = []) => (self as unknown as Worker).postMessage(m, move);

self.onmessage = async (e: MessageEvent<Job>) => {
  const j = e.data;
  try {
    const data = "scout" in j ? await scout(j.scout) : buildTile(await loadRaw(j.x, j.y, j.tile), j.unit, j.tile, tri), move = new Set<ArrayBuffer>();
    const walk = (o: unknown) => { if (ArrayBuffer.isView(o)) move.add(o.buffer as ArrayBuffer); else if (o && typeof o === "object") Object.values(o).forEach(walk); };
    walk(data); post({ id: j.id, data }, [...move]);
  } catch (err) { post({ id: j.id, error: String(err) }); }
};
