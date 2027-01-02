import type { GameSpec } from "../shared/spec.js";
import { makeCity } from "./city";
import { $ } from "./hud";
import { ask, fail, goalText, openGame, siteButtons } from "./open";

// Runs a game made with Godot inside the game page. The game lives in a closed-off frame (public/stage.html), because it may carry scripts written by AI.
// The page hands it its design and its city, piece by piece, and shows the start and end screens around it.
interface End { won: boolean; money: string; goal: string; left: number; km: number; top: number; crashes: number }

/** The Godot base game plays deliveries and taxi shifts. Races, getaways and police stay with the first engine for now. */
export const canPlay = (s: GameSpec) => (s.mission.type === "delivery" || s.mission.type === "taxi") && !s.police.cars;

export async function run() {
  const q = new URLSearchParams(location.search), { spec, entry, gid } = await openGame(), c = makeCity(spec.city), touch = matchMedia("(pointer: coarse)").matches; document.body.classList.add("godot"); if (touch) document.body.classList.add("touch");
  const probe = document.createElement("i"); probe.style.cssText = "position:fixed;visibility:hidden;padding:var(--t) var(--r) var(--b) var(--l)"; document.body.append(probe);
  const fit = () => { const s = getComputedStyle(probe); return { ratio: devicePixelRatio || 1, edges: JSON.stringify([s.paddingLeft, s.paddingTop, s.paddingRight, s.paddingBottom].map(parseFloat)) }; };
  const stage = document.createElement("iframe"); stage.id = "stage"; stage.title = "Driving view"; stage.setAttribute("sandbox", "allow-scripts"); stage.allow = "autoplay"; stage.src = "/stage.html";
  const send = (what: string, data: unknown, move: Transferable[] = []) => stage.contentWindow?.postMessage({ what, data }, "*", move), order = (what: string) => send("order", what), focus = () => { stage.focus(); stage.contentWindow?.focus(); };

  let next = 0, muted = false, city = 0, files = 0, started = false; const bar = () => { $("fill").style.transform = `scaleX(${Math.max(.04, files * .6 + city * .4)})`; };
  const workers = Array.from({ length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, () => { const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); w.onmessage = (e: MessageEvent<{ id: string; data?: Uint8Array; error?: string }>) => { const [x, z] = e.data.id.split("_").map(Number), b = (e.data.data?.buffer ?? null) as ArrayBuffer | null; if (e.data.error) console.warn("Piece failed", e.data.id, e.data.error); send("piece", [x, z, b], b ? [b] : []); }; return w; });
  const on: Record<string, (d: never) => void> = {
    progress: (d: { part: number }) => { city = d.part; bar(); },
    ready: () => { goalText(spec); $("load").hidden = true; $("ready").hidden = false; document.body.dataset.mode = "start"; if (q.has("bot")) { order("bot"); document.body.dataset.mode = "play"; } else $("go").focus({ preventScroll: true }); },
    end: (d: End) => { document.body.dataset.mode = "end"; $("result").textContent = d.won ? { taxi: "Shift complete", delivery: "All delivered", race: "", escape: "" }[spec.mission.type] : "Time's up"; $("sum").textContent = d.won ? spec.winText : spec.loseText; $("facts").textContent = `${d.money} of ${d.goal}${d.won ? ` with ${d.left} seconds left` : ""} · ${Number(d.km).toFixed(1)} km driven · top speed ${d.top} km/h · ${d.crashes === 1 ? "1 crash" : d.crashes + " crashes"}`; $("again").focus(); },
    fps: (d: { fps: number; scale: number; draws: number; triangles: number }) => { if (q.has("stats")) { $("fps").hidden = false; $("fps").textContent = `Godot · ${Math.round(d.fps)} fps · ${(d.triangles / 1e6).toFixed(2)}M triangles · ${d.draws} calls · scale ${d.scale.toFixed(2)}`; } },
    error: (d: { why: string }) => fail(String(d.why)),
  };
  addEventListener("message", e => {
    if (e.source !== stage.contentWindow || !e.data) return; const { what, data } = e.data as { what: string; data: never };
    if (what === "hello" && !started) { started = true; send("start", { spec: JSON.stringify(spec), ...fit() }); }
    else if (what === "piece") { const [ix, iz] = (data as number[]).map(Number); if (Number.isInteger(ix) && Number.isInteger(iz) && Math.abs(ix) < 400 && Math.abs(iz) < 400) workers[next++ % workers.length].postMessage({ id: ix + "_" + iz, x: c.x0 + ix, y: c.y0 + iz, unit: c.unit, tile: c.tile, packed: true }); }
    else if (what === "game") { const [name, json] = data as string[]; if (Object.hasOwn(on, name)) (on[name] as (d: unknown) => void)(JSON.parse(json)); }
    else if (what === "files") { files = Number(data) || 0; bar(); } else if (what === "fail") fail(String(data)); else if (what === "log") console.warn("game:", data);
  });
  addEventListener("resize", () => send("fit", fit()));

  const play = () => { if (gid) ask("games", { do: "play", id: gid }).catch(() => {}); document.body.dataset.mode = "play"; (document.activeElement as HTMLElement | null)?.blur(); order("play"); focus(); };
  $("go").onclick = play; $("again").onclick = play; $("mute").onclick = () => { muted = !muted; order(muted ? "mute" : "sound"); $("mute").setAttribute("aria-pressed", String(muted)); $("mute").textContent = muted ? "Sound off" : "Sound on"; focus(); }; siteButtons(spec, entry, () => touch);
  $("view").replaceWith(stage);
}
