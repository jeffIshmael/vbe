import { api, ApiError, type Card } from "./api";
import { h, icon } from "./dom";

export const KIND = { delivery: "Delivery", taxi: "Taxi", race: "Race", escape: "Getaway" };
export const say = (text: string) => { const t = document.getElementById("toast") ?? document.body.appendChild(h("div", { id: "toast", role: "status" })); t.textContent = text; t.classList.add("on"); clearTimeout(+(t.dataset.t ?? 0)); t.dataset.t = String(setTimeout(() => t.classList.remove("on"), 3200)); };
export const oops = (e: unknown) => e instanceof Error ? e.message : "Something went wrong. Try again.";
/** The front of a game's box: its picture, its city and its title. */
export function cover(g: Card) {
  const art = h("span", { class: "art" }); if (g.cover) art.append(h("img", { src: g.cover, alt: "", loading: "lazy", decoding: "async", onerror: (e: Event) => (e.target as Element).remove() }));
  return h("span", { class: "box", "data-type": g.type || "delivery" }, art, h("span", { class: "strip" }, h("b", null, g.type ? KIND[g.type] : "Game"), h("span", null, g.city)), h("strong", { class: "plate" }, g.title || "Untitled game"));
}
export function like(g: Card, go: (path: string) => void) {
  const b = h("button", { class: "heart", type: "button" }), draw = () => { b.replaceChildren(icon("heart", g.liked), String(g.likes)); b.setAttribute("aria-pressed", String(g.liked)); b.setAttribute("aria-label", `Like ${g.title}. ${g.likes} ${g.likes === 1 ? "like" : "likes"}`); }; draw();
  b.onclick = async () => { b.disabled = true; try { Object.assign(g, await api<{ likes: number; liked: boolean }>("games", { do: "like", id: g.id, on: !g.liked })); draw(); } catch (e) { if (e instanceof ApiError && e.status === 401) go("/signin?next=" + location.pathname); else say(oops(e)); } finally { b.disabled = false; } }; return b;
}
export function tile(g: Card, go: (path: string) => void) {
  return h("li", { class: "game" }, h("a", { href: "/g/" + g.id, "data-out": true, "aria-label": `Play ${g.title}, a ${g.type ? KIND[g.type].toLowerCase() : ""} game in ${g.city}` }, cover(g), h("span", { class: "press" }, icon("play", true), "Play")),
    h("div", { class: "under" }, h("p", null, g.starter ? "A Neon District starter" : `By ${g.by}`, h("small", null, g.plays ? `${g.plays.toLocaleString("en")} ${g.plays === 1 ? "play" : "plays"}` : "No plays yet")), like(g, go)));
}
/** A shelf of community games, with sorting and, on the explore page, search and kinds. */
export function shelf(go: (path: string) => void, full: boolean) {
  let sort = "", type = "", q = "", page = 0, run = 0; const list = h("ul", { class: "shelf" }), note = h("p", { class: "note", hidden: true }), more = h("button", { class: "btn line", type: "button", hidden: true, onclick: () => { page++; load(); } }, "Show more games");
  const load = async () => {
    const n = ++run; if (!page) { list.replaceChildren(...Array.from({ length: full ? 8 : 4 }, () => h("li", { class: "game wait" }, h("span", { class: "box" })))); note.hidden = true; } more.disabled = true;
    try {
      const r = await api<{ games: Card[]; more: boolean }>(`games?${new URLSearchParams({ sort, type, q, page: String(page) })}`); if (n !== run) return; const items = (full ? r.games : r.games.slice(0, 8)).map(g => tile(g, go)); if (page) list.append(...items); else list.replaceChildren(...items);
      more.hidden = !full || !r.more; if (!page && !items.length) { note.textContent = q || type ? "No games match that yet. You could make the first one." : "No games here yet."; note.hidden = false; }
    } catch (e) { if (n !== run) return; if (!page) list.replaceChildren(); note.textContent = oops(e); note.hidden = false; } finally { more.disabled = false; }
  };
  const pick = (label: string, options: [string, string][], set: (v: string) => void) => { const box = h("div", { class: "pick", role: "group", "aria-label": label }); box.append(...options.map(([v, t], i) => h("button", { type: "button", "aria-pressed": String(!i), onclick: (e: Event) => { for (const b of box.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); set(v); page = 0; load(); } }, t))); return box; };
  const bar = h("div", { class: "bar" }, pick("Sort games", [["", "Popular"], ["new", "Newest"]], v => sort = v)); let wait = 0;
  if (full) bar.prepend(h("label", { class: "find" }, icon("search"), h("input", { type: "search", placeholder: "Search a city or a title", "aria-label": "Search games", oninput: (e: Event) => { clearTimeout(wait); wait = window.setTimeout(() => { q = (e.target as HTMLInputElement).value.trim(); page = 0; load(); }, 220); } })), pick("Kind of game", [["", "All"], ...Object.entries(KIND)], v => type = v));
  load(); return { bar, list, note, more };
}
