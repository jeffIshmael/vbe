import { ShapeUtils, Vector2 } from "three";
import { buildTile } from "./tile";
import { loadRaw } from "./live";
import { packPiece } from "./piece";
import { scout } from "./scout";
import type { City } from "./city";

type Job = { id: string; x: number; y: number; unit: number; tile: number; packed?: boolean } | { id: string; scout: City };
const tri = (ring: number[][]) => ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), []);
const tile = async (j: { x: number; y: number; unit: number; tile: number; packed?: boolean }) => { const d = buildTile(await loadRaw(j.x, j.y, j.tile), j.unit, j.tile, tri); return j.packed ? new Uint8Array(packPiece(d, j.unit, j.tile)) : d; };
const post = (m: unknown, move: ArrayBuffer[] = []) => (self as unknown as Worker).postMessage(m, move);

self.onmessage = async (e: MessageEvent<Job>) => {
  const j = e.data;
  try {
    const data = "scout" in j ? await scout(j.scout) : await tile(j), move = new Set<ArrayBuffer>();
    const walk = (o: unknown) => { if (ArrayBuffer.isView(o)) move.add(o.buffer as ArrayBuffer); else if (o && typeof o === "object") Object.values(o).forEach(walk); };
    walk(data); post({ id: j.id, data }, [...move]);
  } catch (err) { post({ id: j.id, error: String(err) }); }
};
