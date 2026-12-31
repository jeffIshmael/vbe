// Plays finished games at high speed in a hidden browser. Each one has to pass its own test drive, then be won again with other seeds.
// Usage: npm run build && npm run playtest -- [spec.json ...] [--seeds 1,2] [--shots folder] [--size 1280x720] [--touch] [--verbose]
import { chromium } from "playwright-core"; import { preview } from "vite"; import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"; import { deflateRawSync } from "node:zlib"; import { basename } from "node:path";
const argv = process.argv.slice(2), val = {}, files = []; for (let i = 0; i < argv.length; i++) { if (!argv[i].startsWith("--")) files.push(argv[i]); else { const k = argv[i].slice(2); val[k] = ["touch", "verbose"].includes(k) ? true : argv[++i]; } }
if (!files.length) files.push(...readdirSync("public/specs").map(f => "public/specs/" + f)); const seeds = String(val.seeds ?? "1,2").split(",").filter(Boolean), [w, h] = String(val.size ?? "1280x720").split("x").map(Number);
const server = await preview({ preview: { port: 0 }, logLevel: "error" }), url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, channel: process.env.CHROME ? undefined : "chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failed = 0; if (val.shots) mkdirSync(val.shots, { recursive: true });
async function run(file) {
  const name = basename(file, ".json"), spec = JSON.parse(readFileSync(file)), page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: !!val.touch, isMobile: !!val.touch }), errors = []; page.on("pageerror", e => errors.push(String(e))); page.on("console", m => { if (m.type() === "error" && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const snap = async n => { if (!val.shots) return; const { data } = await (await page.context().newCDPSession(page)).send("Page.captureScreenshot", { format: "jpeg", quality: 85 }); writeFileSync(`${val.shots}/${name}-${n}.jpg`, Buffer.from(data, "base64")); };
  const t0 = Date.now(); spec.tested = false; await page.goto(`${url}play?ratio=1&bot=1#${deflateRawSync(JSON.stringify(spec)).toString("base64url")}`);
  if (val.shots) { await page.waitForFunction(() => document.body.dataset.mode === "test", null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(2500); await snap("test"); }
  await page.waitForFunction(() => window.vbegame || !document.getElementById("error").hidden, null, { timeout: 280000 });
  if (!await page.evaluate(() => !!window.vbegame)) { console.log(`FAIL ${name}: ${await page.textContent("#error")}`, errors.join(" | ")); failed++; await page.close(); return; }
  console.log(`${name}: ${spec.title}, ready in ${((Date.now() - t0) / 1000).toFixed(1)} s. ${await page.textContent("#proof")}`); await page.evaluate(() => { window.vbegame.manual = true; });
  for (const seed of seeds) {
    const r = await page.evaluate(async verbose => {
      const a = window.vbegame, log = []; if (a.game().time > 0) a.reset(); const g = a.game(); let n = 0;
      for (; n < 110000 && !g.over; n++) { a.step(1 / 120); if (n % 30 === 0) while (a.world.update(g.car.x, g.car.z)) await new Promise(r => setTimeout(r, 20)); if (n % 600 === 0) { await new Promise(r => setTimeout(r)); if (verbose) log.push(`${g.time.toFixed(0)}s left ${g.left | 0} ${g.phase} ${g.done}/${g.total} to ${g.target.name} ${g.toGo() | 0}m ${g.car.speed * 3.6 | 0}km/h police ${g.police.length} place ${g.place} complete ${g.path?.complete}`); } if (n === 3000) window.midway = true; }
      return { phase: g.phase, loss: g.loss, left: g.left | 0, money: g.money, done: g.done, total: g.total, place: g.place, stats: g.stats, log };
    }, !!val.verbose); if (val.verbose) console.log(r.log.join("\n"));
    console.log(`  ${r.phase === "won" ? "won " : "LOST"} seed ${seed}: ${r.done}/${r.total}, place ${r.place}, ${r.left} s left, ${r.stats.crashes} crashes, ${r.stats.busts} busts, ${(r.stats.metres / 1000).toFixed(1)} km${r.phase === "won" ? "" : ", " + r.loss}`); if (r.phase !== "won") failed++;
  }
  if (val.shots) { await page.evaluate(async () => { const a = window.vbegame; a.reset(); a.play(); const g = a.game(); for (let i = 0; i < 1500; i++) { a.step(1 / 120); if (i % 60 === 0) { while (a.world.update(g.car.x, g.car.z)) await new Promise(r => setTimeout(r, 20)); if (i > 1200) a.view(.1, 1); } } a.view(1, 1); a.view(1 / 60, 1); }); await snap("play"); }
  for (const e of new Set(errors)) { console.log("  error:", e); failed++; } await page.close();
}
const queue = [...files]; await Promise.all([1, 2, 3].slice(0, val.shots ? 1 : 3).map(async () => { while (queue.length) await run(queue.shift()); })); await browser.close(); await server.close(); console.log(failed ? `${failed} problems` : "all good"); process.exit(failed ? 1 : 0);
