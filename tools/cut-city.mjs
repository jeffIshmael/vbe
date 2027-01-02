// Cuts a city into pieces on disk, so the Godot game can run without a browser: node tools/cut-city.mjs game.json folder [metres]
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
const [file, dir, reach = "2600"] = process.argv.slice(2); if (!dir) { console.error("Use: node tools/cut-city.mjs game.json folder [metres]"); process.exit(1); }
const spec = JSON.parse(readFileSync(file, "utf8")), v = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" }); mkdirSync(dir, { recursive: true });
const { makeCity } = await v.ssrLoadModule("/src/city.ts"), { loadRaw } = await v.ssrLoadModule("/src/live.ts"), { buildTile } = await v.ssrLoadModule("/src/tile.ts"), { packPiece } = await v.ssrLoadModule("/src/piece.ts"), { ShapeUtils, Vector2 } = await import("three");
const c = makeCity(spec.city), tri = r => ShapeUtils.triangulateShape(r.map(([x, z]) => new Vector2(x, z)), []), jobs = [], n = Math.ceil(reach / c.tile) + 1; let bytes = 0;
for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(Math.max(i * c.tile - c.cx, 0, c.cx - (i + 1) * c.tile), Math.max(j * c.tile - c.cz, 0, c.cz - (j + 1) * c.tile)); if (d < +reach) jobs.push([i, j]); }
while (jobs.length) await Promise.all(jobs.splice(0, 6).map(async ([i, j]) => { const f = `${dir}/${i}_${j}.piece`; if (existsSync(f)) return; const p = Buffer.from(packPiece(buildTile(await loadRaw(c.x0 + i, c.y0 + j, c.tile), c.unit, c.tile, tri), c.unit, c.tile)); bytes += p.length; writeFileSync(f, p); }));
console.log(`${spec.city.name}: ${(bytes / 1e6).toFixed(0)} MB written to ${dir}`); await v.close(); process.exit(0);
