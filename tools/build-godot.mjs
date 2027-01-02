// Exports the Godot base game for the browser into public/godot: node tools/build-godot.mjs
// Needs Godot 4.7.2 and its web export templates. Point GODOT at the program if it is not called "godot".
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
const godot = process.env.GODOT || "godot", run = (...a) => execFileSync(godot, ["--headless", "--path", "godot", ...a], { stdio: ["ignore", "pipe", "pipe"], timeout: 180000 }).toString(), version = run("--version").match(/^\d+\.\d+(\.\d+)?/m)[0], to = `public/godot/${version}`;
if (version !== "4.7.2") throw new Error(`This project uses Godot 4.7.2, not ${version}. To change it, also change ENGINE in src/godot.ts.`);
rmSync("godot/build", { recursive: true, force: true }); mkdirSync("godot/build", { recursive: true }); mkdirSync(to, { recursive: true }); run("--import"); const log = run("--export-release", "Web", "build/engine.html"); if (!existsSync("godot/build/engine.pck")) throw new Error(log);
for (const f of ["engine.js", "engine.wasm", "engine.audio.worklet.js", "engine.audio.position.worklet.js"]) if (!existsSync(`${to}/${f}`)) copyFileSync(`godot/build/${f}`, `${to}/${f}`);
copyFileSync("godot/build/engine.pck", "public/godot/base.pck"); console.log(`Godot ${version}: base game ${(statSync("public/godot/base.pck").size / 1e6).toFixed(1)} MB, engine ${(statSync(to + "/engine.wasm").size / 1e6).toFixed(1)} MB`);
