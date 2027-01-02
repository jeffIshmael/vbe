// Writes the vehicles and trees from src/models.ts as .glb files for the Godot game: node tools/models.mjs
import { writeFileSync } from "node:fs";
import { createServer } from "vite";
const v = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" }), M = await v.ssrLoadModule("/src/models.ts");
function glb(file, parts) {
  const bufs = [], views = [], acc = [], meshes = [], nodes = []; let at = 0;
  const add = (arr, type, minmax) => { const b = Buffer.from(Float32Array.from(arr).buffer), n = type === "VEC3" ? 3 : 4, a = { bufferView: views.length, componentType: 5126, count: arr.length / n, type }; if (minmax) { a.min = [0, 1, 2].map(k => { let m = 1e9; for (let i = k; i < arr.length; i += 3) m = Math.min(m, Math.fround(arr[i])); return m; }); a.max = [0, 1, 2].map(k => { let m = -1e9; for (let i = k; i < arr.length; i += 3) m = Math.max(m, Math.fround(arr[i])); return m; }); } views.push({ buffer: 0, byteOffset: at, byteLength: b.length }); acc.push(a); bufs.push(b); at += b.length; return acc.length - 1; };
  for (const [name, g] of Object.entries(parts)) { const q = g.index ? g.toNonIndexed() : g, A = q.attributes; meshes.push({ name, primitives: [{ attributes: { POSITION: add(A.position.array, "VEC3", true), NORMAL: add(A.normal.array, "VEC3"), COLOR_0: add(A.color.array, "VEC3") } }] }); nodes.push({ name, mesh: meshes.length - 1 }); }
  let j = Buffer.from(JSON.stringify({ asset: { version: "2.0", generator: "Neon District" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors: acc, bufferViews: views, buffers: [{ byteLength: at }] })); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]); const bin = Buffer.concat(bufs), u = (...n) => Buffer.from(Uint32Array.from(n).buffer);
  writeFileSync(`godot/models/${file}.glb`, Buffer.concat([u(0x46546c67, 2, 28 + j.length + bin.length, j.length, 0x4e4f534a), j, u(bin.length, 0x004e4942), bin]));
}
for (const [k, s] of Object.entries(M.SHAPES)) glb(k, { body: s.body, lights: s.lights, wheel: M.wheelGeo }); for (const k of ["bicycle", "motorbike"]) glb(k, M.bikeParts(k === "motorbike")); glb("tree", { tree: M.tree() }); await v.close(); process.exit(0);
