import { validateSpec, type GameSpec } from "../shared/spec.js";
import { api as ask, ApiError, type Card } from "./api";
import { ATTRIBUTION } from "./city";
import { $ } from "./hud";
import { unpack } from "./link";
import { mmss } from "./test-drive";

// What every game page does, whichever engine runs the game: find the game, fill in the start screen, and the share and like buttons.
export { ask };
export type Entry = (Card & { mine: boolean }) | null;
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : w.endsWith("sh") ? "es" : "s"}`;
export const fail = (m: string) => { document.body.dataset.mode = "start"; $("load").hidden = $("ready").hidden = true; $("error").hidden = $("out").hidden = false; $("error").textContent = m; };

async function find(): Promise<{ spec: GameSpec; entry: Entry; gid?: string }> {
  const q = new URLSearchParams(location.search), lost = "We could not read this game. Check that you copied the whole link."; let spec: GameSpec, entry: Entry = null; const gid = location.pathname.match(/^\/g\/([\w-]+)$/)?.[1] ?? q.get("g") ?? undefined;
  if (gid) { const r = await ask<{ game: Card & { mine: boolean }; spec: GameSpec }>("games?id=" + encodeURIComponent(gid)); spec = r.spec; entry = r.game; } else
  if (location.hash.length > 1) spec = await unpack(location.hash.slice(1)).catch(() => { throw new Error(lost); }) as GameSpec;
  else { const id = (q.get("game") ?? "night-taxi-tokyo").replace(/[^a-z0-9-]/g, ""), r = await fetch(`${import.meta.env.BASE_URL}specs/${id}.json`); if (!r.ok || !/json/.test(r.headers.get("content-type") ?? "")) throw new Error("We could not find this game. Check the link, then reload."); spec = await r.json(); }
  if (!gid) delete spec.code; // scripts only come from games the site has tested
  const bad = validateSpec(spec); if (bad.length) { console.error(bad); throw new Error(lost); } return { spec, entry, gid };
}
let found: ReturnType<typeof find> | null = null, shown = false;
export async function openGame() {
  const g = await (found ??= find()), { spec } = g; if (shown) return g; shown = true;
  $("title").textContent = document.title = spec.title; $("tag").textContent = spec.tagline; $("credit").textContent = `Map data: ${ATTRIBUTION}`; $("loading").textContent = `Loading ${spec.city.name}`;
  // the game's own colour, made light enough to read on the dark screen
  const n = parseInt(spec.accent.slice(1), 16), [r, gr, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => v / 255), hi = Math.max(r, gr, b), lo = Math.min(r, gr, b), l = (hi + lo) / 2, d = hi - lo, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = !d ? 0 : hi === r ? ((gr - b) / d + 6) % 6 : hi === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
  document.documentElement.style.setProperty("--cab", `hsl(${h * 60} ${s * 100}% ${Math.max(60, l * 100)}%)`); return g;
}
export function goalText(spec: GameSpec) {
  $("help").replaceChildren(...(spec.help ?? []).map(t => Object.assign(document.createElement("li"), { textContent: t })));
  const m = spec.mission; $("goal2").textContent = ({ taxi: () => `Earn ${m.currency}${m.target!.toLocaleString("en")} before the clock runs out`, delivery: () => `Earn ${m.currency}${m.target!.toLocaleString("en")} delivering ${m.cargo}`, race: () => m.rivals ? `Beat ${plural(m.rivals, "rival")} through ${m.places.length} checkpoints` : `Pass ${m.places.length} checkpoints in time`, escape: () => `Reach ${m.places.length} hideouts without being caught` })[m.type]() + `. Time: ${mmss(m.timeLimitSec)}.`; $("go").textContent = { taxi: "Start the meter", delivery: "Start delivering", race: "Start the race", escape: "Start the getaway" }[m.type];
}
export function siteButtons(spec: GameSpec, entry: Entry, touch: () => boolean) {
  for (const b of document.querySelectorAll<HTMLButtonElement>(".copy")) b.onclick = async () => { const url = location.href.replace(/[?&](bot|stats|seed|ratio)[^&#]*/g, ""); try { if (touch() && navigator.share) await navigator.share({ title: spec.title, text: spec.tagline, url }); else { await navigator.clipboard.writeText(url); b.textContent = "Link copied"; setTimeout(() => b.textContent = "Copy link", 2000); } } catch (e) { if ((e as Error).name !== "AbortError") prompt("Copy this link:", url); } };
  if (!entry) return; const g = entry; $("by").textContent = g.starter ? "A Neon District starter" : g.mine ? `Made by you with ${g.used ?? 0} credits` : `Made by ${g.by}`;
  const draw = () => document.querySelectorAll(".like").forEach(x => { x.textContent = `${g.liked ? "Liked" : "Like"}${g.likes ? " · " + g.likes : ""}`; x.setAttribute("aria-pressed", String(g.liked)); });
  for (const b of document.querySelectorAll<HTMLButtonElement>(".like")) { b.hidden = false; draw(); b.onclick = async () => { try { const r = await ask<{ likes: number; liked: boolean }>("games", { do: "like", id: g.id, on: !g.liked }); Object.assign(g, r); draw(); } catch (e) { if (e instanceof ApiError && e.status === 401) location.href = "/signin?next=" + encodeURIComponent(location.pathname); else b.textContent = "Try again"; } }; }
}
