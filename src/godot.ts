import type { GameSpec } from "../shared/spec.js";
import { makeCity } from "./city";
import { $ } from "./hud";
import { ask, fail, goalText, openGame, siteButtons } from "./open";

// Runs a game made with Godot inside the game page. The page hands the game its design and its city, piece by piece, through window.neonhost.
// The other half of this conversation is godot/scripts/source.gd.
const HOME = "/godot/", ENGINE = HOME + "4.7.2/engine";
interface Runner { startGame(): Promise<void>; requestQuit(): void }
interface RunnerClass { new(o: Record<string, unknown>): Runner; getMissingFeatures(o: { threads: boolean }): string[] }
interface End { won: boolean; money: string; goal: string; left: number; km: number; top: number; crashes: number }

/** The Godot base game plays deliveries and taxi shifts. Races, getaways and police stay with the first engine for now. */
export const canPlay = (s: GameSpec) => (s.mission.type === "delivery" || s.mission.type === "taxi") && !s.police.cars;

export async function run() {
  const q = new URLSearchParams(location.search), { spec, entry, gid } = await openGame(), c = makeCity(spec.city), touch = matchMedia("(pointer: coarse)").matches; document.body.classList.add("godot"); if (touch) document.body.classList.add("touch");
  await new Promise<void>((ok, no) => { const s = document.createElement("script"); s.src = ENGINE + ".js"; s.onload = () => ok(); s.onerror = () => no(new Error("The game engine did not load. Check your connection, then reload.")); document.head.append(s); });
  const Engine = (window as unknown as { Engine: RunnerClass }).Engine; if (Engine.getMissingFeatures({ threads: false }).length) throw new Error("This game needs WebGL 2, which this browser does not have switched on.");

  let give: (ix: number, iz: number, b: ArrayBuffer | null) => void = () => {}, order: (what: string) => void = () => {}, next = 0, muted = false, city = 0, files = 0; const bar = () => { $("fill").style.transform = `scaleX(${Math.max(.04, files * .6 + city * .4)})`; };
  const workers = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, () => { const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); w.onmessage = (e: MessageEvent<{ id: string; data?: Uint8Array; error?: string }>) => { const [x, z] = e.data.id.split("_").map(Number); if (e.data.error) console.warn("Piece failed", e.data.id, e.data.error); give(x, z, e.data.data ? e.data.data.buffer as ArrayBuffer : null); }; return w; });
  const on: Record<string, (d: never) => void> = {
    progress: (d: { part: number }) => { city = d.part; bar(); },
    ready: () => { goalText(spec); $("load").hidden = true; $("ready").hidden = false; document.body.dataset.mode = "start"; if (q.has("bot")) { order("bot"); document.body.dataset.mode = "play"; } else $("go").focus({ preventScroll: true }); },
    end: (d: End) => { document.body.dataset.mode = "end"; $("result").textContent = d.won ? { taxi: "Shift complete", delivery: "All delivered", race: "", escape: "" }[spec.mission.type] : "Time's up"; $("sum").textContent = d.won ? spec.winText : spec.loseText; $("facts").textContent = `${d.money} of ${d.goal}${d.won ? ` with ${d.left} seconds left` : ""} · ${d.km.toFixed(1)} km driven · top speed ${d.top} km/h · ${d.crashes === 1 ? "1 crash" : d.crashes + " crashes"}`; $("again").focus(); },
    fps: (d: { fps: number; scale: number; draws: number; triangles: number }) => { if (q.has("stats")) { $("fps").hidden = false; $("fps").textContent = `Godot · ${Math.round(d.fps)} fps · ${(d.triangles / 1e6).toFixed(2)}M triangles · ${d.draws} calls · scale ${d.scale.toFixed(2)}`; } },
    error: (d: { why: string }) => fail(d.why),
  };
  const probe = document.createElement("i"); probe.style.cssText = "position:fixed;visibility:hidden;padding:var(--t) var(--r) var(--b) var(--l)"; document.body.append(probe);
  const host = {
    join(piece: typeof give, told: typeof order) { give = piece; order = told; }, spec: () => JSON.stringify(spec), scale: () => devicePixelRatio || 1,
    edges() { const c = getComputedStyle(probe); return JSON.stringify([c.paddingLeft, c.paddingTop, c.paddingRight, c.paddingBottom].map(parseFloat)); },
    piece(ix: number, iz: number) { workers[next++ % workers.length].postMessage({ id: ix + "_" + iz, x: c.x0 + ix, y: c.y0 + iz, unit: c.unit, tile: c.tile, packed: true }); },
    tell(what: string, json: string) { (on[what] as ((d: unknown) => void) | undefined)?.(JSON.parse(json)); }, order: (w: string) => order(w),
  };
  (window as unknown as { neonhost: typeof host }).neonhost = host;

  const play = () => { if (gid) ask("games", { do: "play", id: gid }).catch(() => {}); document.body.dataset.mode = "play"; (document.activeElement as HTMLElement | null)?.blur(); order("play"); $("view").focus(); };
  $("go").onclick = play; $("again").onclick = play; $("mute").onclick = () => { muted = !muted; order(muted ? "mute" : "sound"); $("mute").setAttribute("aria-pressed", String(muted)); $("mute").textContent = muted ? "Sound off" : "Sound on"; $("mute").blur(); $("view").focus(); }; siteButtons(spec, entry, () => touch);
  const canvas = $<HTMLCanvasElement>("view"); canvas.tabIndex = -1; canvas.style.outline = "none";
  await new Engine({ canvas, executable: ENGINE, mainPack: HOME + "base.pck", canvasResizePolicy: 2, focusCanvas: false, experimentalVK: false, args: [], fileSizes: {}, onProgress: (got: number, all: number) => { files = all ? got / all : Math.min(.95, got / 4.1e7); bar(); }, onPrintError: (...a: unknown[]) => console.error(...a) }).startGame(); files = 1; bar();
}
