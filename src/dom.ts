type Kid = Node | string | null | undefined | false;
type Props = Record<string, unknown>;
/** Builds an element. Text always goes in as text, so what players type can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === false || v === null) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener); else if (k === "class") e.className = String(v); else if (k === "style") e.style.cssText = String(v); else if (k === "value") (e as HTMLInputElement).value = String(v); else e.setAttribute(k, v === true ? "" : String(v));
  }
  e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
const ICONS = {
  plus: "M12 5v14M5 12h14", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", compass: "M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z", coin: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5l1.4 3 3.1.4-2.3 2.2.6 3.2-2.8-1.6-2.8 1.6.6-3.2-2.3-2.2 3.1-.4z",
  heart: "M12 20S4 15 4 9.3A4.3 4.3 0 0112 7a4.3 4.3 0 018 2.3C20 15 12 20 12 20z", play: "M7 4.5v15l12-7.5z", dots: "M5 12h.01M12 12h.01M19 12h.01", search: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.5 4.5", back: "M14 5l-7 7 7 7", check: "M5 12.5l4.5 4.5L19 7.5", pin: "M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.800 12 21 12 21zM12 7.500a2.200 2.200 0 100 4.400 2.200 2.200 0 000-4.400z"
};
export function icon(name: keyof typeof ICONS, solid = false) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", solid ? "ic solid" : "ic"); p.setAttribute("d", ICONS[name]); s.append(p); return s; }
const store = (() => { try { sessionStorage.setItem("t", "1"); sessionStorage.removeItem("t"); return sessionStorage; } catch { return null; } })();
/** Remembers small things, such as the prompt, while the player signs in or pays. */
export const keep = { get: (k: string) => store?.getItem(k) ?? "", set: (k: string, v: string) => { if (v) store?.setItem(k, v); else store?.removeItem(k); } };
