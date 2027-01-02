import { api, ApiError } from "./api";
import { makeCity, type CityAt } from "./city";
import { h, icon, keep } from "./dom";
import { globe } from "./globe";
import type { Scout } from "./scout";
import { oops } from "./shelf";

type City = CityAt & { cc: string };
type Kind = "taxi" | "delivery" | "race" | "escape";
interface Brief { supported: boolean; reason: string; closest: string; type: Kind; cities: City[]; used: number; hold: number }
const NAMES: Record<Kind, string> = { delivery: "Delivery game", taxi: "Taxi game", race: "Street race", escape: "Police getaway" };
let majors: City[] | null = null, worker: Worker | null = null, count = 0; const waiting = new Map<string, { ok: (s: Scout) => void; no: (e: Error) => void }>();
function scout(c: City) {
  if (!worker) { worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); worker.onmessage = e => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (e.data.data) w?.ok(e.data.data); else { console.error(e.data.error); w?.no(new Error("The map for this city did not load. Check your connection and try again.")); } }; }
  const id = String(++count); return new Promise<Scout>((ok, no) => { waiting.set(id, { ok, no }); worker!.postMessage({ id, scout: makeCity(c) }); });
}
/** Types example ideas into the empty box, one after another. */
function tease(area: HTMLTextAreaElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; let i = 0, n = 0, rest = 0;
  const t = setInterval(() => { if (!area.isConnected && n) return clearInterval(t); if (area.value || rest-- > 0) return; const s = "Make a game with " + IDEAS[i]; if (n > s.length) { i = (i + 1) % IDEAS.length; n = 1; return; } area.placeholder = s.slice(0, Math.max(18, n)); n = Math.max(18, n) + 1; if (n > s.length) rest = 45; }, 45);
}
const IDEAS = ["a bicycle courier delivering pizza across Nairobi", "midnight ramen deliveries by motorbike in Tokyo", "a sunset street race through Lagos", "a taxi shift in Mumbai during the monsoon"];
export const EXAMPLES = ["Bicycle pizza deliveries across Nairobi", "Midnight ramen run on a motorbike in Tokyo, raining", "Sunset street race through Lagos", "Escape the cops in New York in a black sports car"];
/** The box people type their game into. */
export function promptBox(submit: (text: string, fail: (m: string) => void) => void, locked = false) {
  const err = h("p", { class: "err", role: "alert", hidden: true }), fail = (m: string) => { err.textContent = m; err.hidden = !m; };
  const area = h("textarea", { rows: 3, maxlength: 600, "aria-label": "Describe your game", placeholder: EXAMPLES[0], oninput: () => { fail(""); keep.set("prompt", area.value); } }), go = h("button", { class: "btn main", type: "submit", "aria-disabled": locked, "aria-describedby": locked ? "tip" : undefined }, "Make my game"), gate = h("div", { class: "gate" }, go, locked && h("a", { id: "tip", href: "/signin?next=/home" }, "Sign in to generate your game"));
  if (locked) document.addEventListener("click", e => { if (!gate.contains(e.target as Node)) gate.classList.remove("show"); });
  const form = h("form", { class: "prompt", onsubmit: (e: Event) => { e.preventDefault(); if (locked) { gate.classList.add("show"); return; } const t = area.value.trim(); if (t.length < 3) { fail("Describe the game you want first."); area.focus(); return; } keep.set("prompt", t); submit(t, fail); } }, area, h("div", { class: "foot" }, gate));
  area.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } }); area.value = keep.get("prompt"); tease(area);
  const set = (t: string) => { area.value = t; keep.set("prompt", t); fail(""); area.focus(); };
  const ideas = h("div", { class: "ideas" }, ...EXAMPLES.map(t => h("button", { type: "button", onclick: () => set(t) }, t))); return { form, err, ideas, area, go, set };
}

/** Takes a prompt through the steps to a finished design: check the idea, confirm the city, design it and measure the credits. */
export function maker(o: { hold: number; needCredit: () => void; signin: () => void; spent: (left: number) => void; step?: (busy: boolean) => void; team: (id: string) => void }) {
  const root = h("div", { class: "maker" }); let brief: Brief | null = null, prompt = "", job: Promise<Scout> | null = null, city: City | null = null, listed = true;
  const handle = (e: unknown, fail: (m: string) => void) => { if (e instanceof ApiError && e.status === 401) o.signin(); else if (e instanceof ApiError && e.need === "credits") { ask(); o.needCredit(); } else fail(oops(e)); };
  const ask = () => { job = null; o.step?.(false); const p = promptBox(start); root.replaceChildren(p.form, p.err, p.ideas); return p; };
  async function start(t: string, fail: (m: string) => void) {
    prompt = t; const b = root.querySelector<HTMLButtonElement>(".prompt .btn"); if (b) { b.disabled = true; b.textContent = "Reading your idea"; }
    try { brief = await api<Brief>("brief", { prompt }); if (brief.supported) plan(); else { const c = brief.closest; root.replaceChildren(h("section", { class: "card" }, h("h2", null, "That one is not ready yet"), h("p", null, brief.reason), h("div", { class: "row" }, c && h("button", { class: "btn main", type: "button", onclick: () => { keep.set("prompt", c); const p = ask(); p.form.requestSubmit(); } }, `Make this instead: ${c}`), h("button", { class: "btn line", type: "button", onclick: ask }, "Change my idea")))); } }
    catch (e) { handle(e, fail); } finally { if (b?.isConnected) { b.disabled = false; b.textContent = "Make my game"; } }
  }
  function plan(again?: string) {
    o.step?.(true); const name = h("h2"), facts = h("p", { class: "facts", "aria-live": "polite" }), err = h("p", { class: "err", role: "alert", hidden: true }), others = h("div", { class: "ideas" }), hits = h("div", { class: "hits" }), go = h("button", { class: "btn main", type: "button", disabled: true, onclick: () => make() }, "Generate game");
    const input = h("input", { type: "search", placeholder: "Type a city or coordinates", "aria-label": "Search for a city or type coordinates", autocomplete: "off" }), search = h("div", { class: "citysearch", hidden: true }, h("label", { class: "find" }, icon("search"), input), hits), fail = (m: string) => { err.textContent = m; err.hidden = !m; };
    let away: { lat: number; lon: number } | null = null; const here = h("button", { class: "btn main here", type: "button", hidden: true, onclick: () => away && point(away.lat, away.lon) }, icon("pin"), "Start the game here");
    const ball = globe({ city: c => choose(c), point: (lat, lon) => point(lat, lon), moved: a => { away = a; here.hidden = !a; } }); ball.root.append(here); if (majors) ball.major(majors); else api<{ cities: City[] }>("cities?major=1").then(r => { majors = r.cities; ball.major(majors); if (!city) suggest(); }, () => {});
    const change = h("button", { class: "btn line", type: "button", onclick: () => find() }, "Change place");
    const suggest = () => others.replaceChildren(...(majors ?? []).slice(0, 6).map(x => h("button", { type: "button", onclick: () => choose(x) }, `${x.name}, ${x.country}`)));
    const find = () => { job = null; city = null; name.textContent = "Where should it be?"; facts.textContent = "Turn the globe and pick a city, or search for one."; change.hidden = true; search.hidden = false; go.disabled = true; input.value = ""; hits.replaceChildren(); fail(""); ball.world(); suggest(); };
    /** Any spot on the map: the nearest city gives it a name, and the game starts exactly there. */
    const point = async (lat: number, lon: number) => { fail(""); here.hidden = true; try { const { cities } = await api<{ cities: City[] }>(`cities?near=${lat.toFixed(5)},${lon.toFixed(5)}`); if (cities[0]) choose(cities[0]); else fail("There is no city near that spot. Pick somewhere closer to one."); } catch (e) { fail(oops(e)); } };
    const choose = (c: City) => {
      city = c; name.textContent = `${c.name}, ${c.country}`; change.hidden = false; search.hidden = true; go.disabled = true; facts.textContent = "Looking over the streets"; fail(""); ball.fly(c); const mine = job = scout(c);
      mine.then(s => { if (job !== mine) return; ball.streets(s, c); if (s.places.length < 4 || s.km < 12) { facts.textContent = "There are too few streets here for a game. Move the map or choose a bigger city."; return; } facts.textContent = `Stops could include ${s.places.slice(0, 3).map(p => p.name).join(", ")}. Drag the map to start somewhere else.`; go.disabled = false; }, e => { if (job === mine) { facts.textContent = ""; fail(oops(e)); } });
      const rest = (brief?.cities ?? []).filter((x, i, a) => (x.name !== c.name || x.country !== c.country) && a.findIndex(q => q.name === x.name && q.country === x.country) === i).slice(0, 3); others.replaceChildren(...rest.map(x => h("button", { type: "button", onclick: () => choose(x) }, `${x.name}, ${x.country}`)));
    };
    let wait = 0; input.oninput = () => { clearTimeout(wait); const q = input.value.trim(); wait = window.setTimeout(async () => { if (q.length < 2) { hits.replaceChildren(); return; } try { const { cities } = await api<{ cities: City[]; used: number }>("cities?q=" + encodeURIComponent(q)); if (input.value.trim() !== q) return; hits.replaceChildren(...cities.map(c => h("button", { type: "button", onclick: () => choose(c) }, h("b", null, c.name), " " + c.country))); if (!cities.length) hits.textContent = "No city by that name. Check the spelling."; } catch (e) { fail(oops(e)); } }, 180); };
    input.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); hits.querySelector("button")?.click(); } };
    const open = h("input", { type: "checkbox", onchange: () => listed = open.checked }); open.checked = listed;
    root.replaceChildren(h("section", { class: "card plan" }, h("p", { class: "quote" }, `“${prompt}”`), h("div", { class: "head" }, h("div", null, h("span", { class: "tag", "data-type": brief!.type }, NAMES[brief!.type]), name), change), search, ball.root, facts, others, h("label", { class: "check" }, open, h("span", null, h("b", null, "Show it in the community"), "Anyone can find, play and like it. Turn this off to keep it to people with the link.")), err, h("p", { class: "hint" }, `Credits are measured while your game is generated. It can take up to ${brief!.hold ?? o.hold} and you only pay for what it uses.`), h("div", { class: "row" }, go, h("button", { class: "btn line", type: "button", onclick: ask }, "Change my idea"))));
    if (city && again) { const c = city; choose(c); fail(again); } else if (brief!.cities.length) choose(brief!.cities[0]); else find();
  }
  async function make() {
    if (!city || !brief || !job) return; const used = h("b", null, String(brief.used)); const c = city, steps = ["Picking real streets and stops", "Designing the game", "Opening the city for a test drive"].map(t => h("li", null, icon("check"), t)), at = (n: number) => steps.forEach((s, i) => s.dataset.state = i < n ? "done" : i === n ? "now" : "");
    root.replaceChildren(h("section", { class: "card making", "aria-live": "polite" }, h("h2", null, `Building ${c.name}`), h("ol", { class: "steps" }, ...steps), h("p", { class: "meter" }, used, "credits used so far"), h("p", null, "Next, a test driver plays your game and has to win it. If it cannot be won, you get every credit back."))); at(0);
    try { const s = await job; at(1); const r = await api<{ id: string; credits: number; used: number; team?: boolean }>("design", { prompt, type: brief.type, city: c, places: s.places, listed }); o.spent(r.credits); if (r.team) { keep.set("prompt", ""); o.team(r.id); return; } at(2); used.textContent = String(r.used); keep.set("prompt", ""); await new Promise(f => setTimeout(f, 900)); location.href = "/g/" + r.id; }
    catch (e) { if (e instanceof ApiError && (e.status === 401 || e.need)) handle(e, () => {}); else plan(oops(e)); }
  }
  ask(); return { root, run: () => root.querySelector<HTMLFormElement>(".prompt")?.requestSubmit() };
}
