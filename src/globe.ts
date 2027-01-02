import { geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import { makeCity, toWorld, type CityAt } from "./city";
import { h } from "./dom";
import type { Scout } from "./scout";

type Topo = Parameters<typeof feature>[0];
type Shape = Parameters<ReturnType<typeof geoPath>>[0];
interface Land { land: Shape; borders: Shape }
export interface Place extends CityAt { cc: string }
const EARTH = 6371000, RAD = Math.PI / 180, BLOCK = 3200; // BLOCK: metres across when the map shows one neighbourhood
const SEA = "#e3eafd", PAPER = "#fff", EDGE = "#b9c6ec", DOT = "#5f83f0", INK = "#1c0f1f", ROADS = ["#dde3f3", "#b9c6ec", "#86a4f7"];
const shapes = (t: unknown): Land => { const o = (t as { objects: Record<string, never> }).objects; return { land: feature(t as Topo, o.land) as unknown as Shape, borders: mesh(t as Topo, o.countries, ((a: unknown, b: unknown) => a !== b) as never) as unknown as Shape }; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** A globe that can be turned, and that zooms all the way from space to the streets of one neighbourhood. */
export function globe(on: { city: (c: Place) => void; point: (lat: number, lon: number) => void; moved: (away: { lat: number; lon: number } | null) => void }) {
  const cv = h("canvas", { role: "img", "aria-label": "Globe" }), plus = h("button", { type: "button", "aria-label": "Zoom in", onclick: () => zoom(3) }, "+"), minus = h("button", { type: "button", "aria-label": "Zoom out", onclick: () => zoom(1 / 3) }, "−"), root = h("div", { class: "globe" }, cv, h("div", { class: "zoom" }, plus, minus));
  const g = cv.getContext("2d")!, proj = geoOrthographic().clipAngle(90).precision(.4), path = geoPath(proj, g), lines = geoGraticule10(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, lon = 20, lat = 8, k = 0, coarse: Land | null = null, fine: Land | null = null, asked = false, marks: Place[] = [], city: Place | null = null, roads: { at: ReturnType<typeof makeCity>; far: Path2D; mid: Path2D; big: Path2D; stops: [number, number][] } | null = null;
  let fly: { t0: number; ms: number; way: (t: number) => [number, number]; k0: number; km: number; k1: number } | null = null, due = 0;
  const fit = () => Math.min(W, H) * .46, street = () => EARTH * Math.max(W, H) / BLOCK, perM = () => k / EARTH;
  const draw = () => { if (!due) due = requestAnimationFrame(frame); };
  import("world-atlas/countries-110m.json").then(m => { coarse = shapes(m.default); draw(); });
  const detail = () => { if (asked) return; asked = true; import("world-atlas/countries-50m.json").then(m => { fine = shapes(m.default); draw(); }, () => { asked = false; }); };

  function frame(now: number) {
    due = 0; if (!W) return;
    if (fly) { const t = clamp((now - fly.t0) / fly.ms, 0, 1), a = fly.way(ease((t - .1) / .6)); [lon, lat] = a; const L = Math.log, out = ease(t / .35), into = ease((t - .35) / .65); k = Math.exp(t < .35 ? L(fly.k0) + (L(fly.km) - L(fly.k0)) * out : L(fly.km) + (L(fly.k1) - L(fly.km)) * into); if (t >= 1) fly = null; else draw(); told(); }
    const d = Math.min(2, devicePixelRatio || 1); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = g.lineCap = "round"; proj.rotate([-lon, -lat]).scale(k).translate([W / 2, H / 2]).clipExtent([[-20, -20], [W + 20, H + 20]]);
    const deep = ease(Math.log(k / (fit() * 22)) / 2.2), L = k > fit() * 3.2 && fine ? fine : coarse; if (k > fit() * 2.2 || fly) detail(); // the coastline fades out before it gets too rough
    g.beginPath(); g.arc(W / 2, H / 2, k, 0, 7); g.fillStyle = SEA; g.fill();
    if (deep < 1) {
      g.globalAlpha = 1 - deep; g.beginPath(); path(lines); g.strokeStyle = "#d3ddf8"; g.lineWidth = .7; g.stroke();
      if (L) { g.beginPath(); path(L.land); g.fillStyle = PAPER; g.fill(); g.strokeStyle = EDGE; g.lineWidth = 1; g.stroke(); g.beginPath(); path(L.borders); g.strokeStyle = "#d5ddf3"; g.stroke(); } g.globalAlpha = 1;
    }
    if (deep > 0) { g.globalAlpha = deep; g.fillStyle = "#f6f7fb"; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    const px = perM();
    if (roads && px * BLOCK > W / 9) {
      const p = toWorld(roads.at, lat, lon); g.save(); g.globalAlpha = ease(Math.log(px * BLOCK * 9 / W) / 1.6); g.translate(W / 2, H / 2); g.scale(px, px); g.translate(-p.x, -p.z);
      for (const [q, w, c] of [[roads.far, 9, ROADS[0]], [roads.mid, 15, ROADS[1]], [roads.big, 24, ROADS[2]]] as const) { g.lineWidth = w; g.strokeStyle = c; g.stroke(q); }
      for (const [x, z] of roads.stops) { g.beginPath(); g.arc(x, z, 5 / px, 0, 7); g.fillStyle = INK; g.fill(); g.lineWidth = 2 / px; g.strokeStyle = "#fff"; g.stroke(); } g.restore();
    }
    if (deep < 1) {
      const used: [number, number, number, number][] = []; g.globalAlpha = 1 - deep; g.font = '700 13px "M PLUS 2",system-ui,sans-serif'; g.textBaseline = "middle";
      const seen = (city ? [city, ...marks.filter(x => x.name !== city!.name || x.cc !== city!.cc)] : marks).flatMap(m => { const q = spot(m.lat, m.lon); return q ? [{ m, q, me: m === city }] : []; });
      for (const { q, me } of seen) { g.beginPath(); g.arc(q[0], q[1], me ? 7 : 4, 0, 7); g.fillStyle = me ? INK : DOT; g.fill(); g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke(); }
      for (const { m, q, me } of seen) {
        const w = g.measureText(m.name).width, x = q[0] + (me ? 12 : 8), b: [number, number, number, number] = [x - 4, q[1] - 10, x + w + 4, q[1] + 10]; if (b[2] > W - 4 || used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]) || (!me && seen.some(o => o.m !== m && o.q[0] > b[0] - 2 && o.q[0] < b[2] && Math.abs(o.q[1] - q[1]) < 9))) continue; used.push(b); g.lineWidth = 4; g.strokeStyle = "rgb(255 255 255/.9)"; g.strokeText(m.name, x, q[1]); g.fillStyle = INK; g.fillText(m.name, x, q[1]);
      } g.globalAlpha = 1;
    }
    if (city && deep >= 1) { const q = spot(city.lat, city.lon), c = q && { x: q[0], y: q[1] }; if (c) { g.beginPath(); g.moveTo(c.x, c.y); g.bezierCurveTo(c.x - 5, c.y - 11, c.x - 13, c.y - 16, c.x - 13, c.y - 25); g.arc(c.x, c.y - 25, 13, Math.PI, 0); g.bezierCurveTo(c.x + 13, c.y - 16, c.x + 5, c.y - 11, c.x, c.y); g.fillStyle = INK; g.fill(); g.lineWidth = 2; g.strokeStyle = "#fff"; g.stroke(); g.beginPath(); g.arc(c.x, c.y - 25, 4.5, 0, 7); g.fillStyle = "#9db8ff"; g.fill(); } }
  }
  /** Where a place is on the canvas, or null when it is round the back. */
  const spot = (la: number, lo: number): [number, number] | null => { const c = Math.sin(lat * RAD) * Math.sin(la * RAD) + Math.cos(lat * RAD) * Math.cos(la * RAD) * Math.cos((lo - lon) * RAD); if (c < .05) return null; return [W / 2 + k * Math.cos(la * RAD) * Math.sin((lo - lon) * RAD), H / 2 - k * (Math.cos(lat * RAD) * Math.sin(la * RAD) - Math.sin(lat * RAD) * Math.cos(la * RAD) * Math.cos((lo - lon) * RAD))]; };
  const told = () => { if (fly || !city || perM() * BLOCK < W / 3) return on.moved(null); const d = Math.hypot(lat - city.lat, (lon - city.lon) * Math.cos(lat * RAD)) * RAD * EARTH; on.moved(d > 350 ? { lat, lon } : null); };
  const zoom = (by: number, x = W / 2, y = H / 2) => { fly = null; const was = k; k = clamp(k * by, fit() * .9, street() * 2); pan((W / 2 - x) * (1 - was / k) * -1, (H / 2 - y) * (1 - was / k) * -1); };
  function pan(dx: number, dy: number) { fly = null; lat = clamp(lat + dy / k / RAD, -80, 80); lon -= dx / k / RAD / Math.max(.2, Math.cos(lat * RAD)); lon = ((lon + 540) % 360) - 180; draw(); told(); }

  const held = new Map<number, { x: number; y: number }>(); let moved = 0;
  const at = (e: PointerEvent | WheelEvent | MouseEvent) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); held.set(e.pointerId, at(e)); if (held.size === 1) moved = 0; });
  cv.addEventListener("pointermove", e => {
    const a = held.get(e.pointerId), b = at(e); if (!a) { cv.style.cursor = near(b.x, b.y) ? "pointer" : "grab"; return; }
    if (held.size === 1) { moved += Math.hypot(b.x - a.x, b.y - a.y); if (moved > 5) pan(b.x - a.x, b.y - a.y); } else { moved = 99; const o = [...held].find(([i]) => i !== e.pointerId)![1], d0 = Math.hypot(a.x - o.x, a.y - o.y), d1 = Math.hypot(b.x - o.x, b.y - o.y); if (d0 > 10) zoom(d1 / d0, (b.x + o.x) / 2, (b.y + o.y) / 2); } held.set(e.pointerId, b);
  });
  const up = (e: PointerEvent) => { const was = held.delete(e.pointerId); if (e.type !== "pointerup" || !was || held.size || moved > 5) return; const p = at(e), m = near(p.x, p.y); if (m) return on.city(m); if (perM() * BLOCK > W / 9) return; if (Math.hypot(p.x - W / 2, p.y - H / 2) > k) return; const q = proj.invert!([p.x, p.y]); if (q) on.point(q[1], q[0]); };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("wheel", e => { e.preventDefault(); const p = at(e); zoom(Math.exp(-clamp(e.deltaY, -120, 120) * .004), p.x, p.y); }, { passive: false });
  const near = (x: number, y: number) => { if (perM() * BLOCK > W / 9) return null; let best: Place | null = null, d = 16; for (const m of marks) { const q = spot(m.lat, m.lon); if (!q) continue; const n = Math.hypot(q[0] - x, q[1] - y); if (n < d) { d = n; best = m; } } return best; };
  new ResizeObserver(() => { const r = cv.getBoundingClientRect(); if (!r.width) return; const was = W ? k / fit() : 0; W = r.width; H = r.height; const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * d); cv.height = Math.round(H * d); if (!was) k = fit(); else if (!fly) k = was * fit(); if (wait) { const w = wait; wait = null; w(); } draw(); }).observe(cv);

  let wait: (() => void) | null = null;
  const go = (la: number, lo: number, to: () => number) => { const run = () => { const k1 = to(), a = geoInterpolate([lon, lat], [lo, la]), apart = Math.hypot(la - lat, (((lo - lon + 540) % 360) - 180) * Math.cos(la * RAD)) * RAD * k; if (still) { [lon, lat, k] = [lo, la, k1]; fly = null; draw(); told(); return; } const close = apart < W * 1.5; fly = { t0: performance.now(), ms: close ? 900 : 3200, way: a, k0: k, km: close ? Math.min(k, k1) : Math.min(k, fit() * 1.15), k1 }; draw(); }; if (W) run(); else wait = run; };
  return {
    root, major(list: Place[]) { marks = list; draw(); },
    /** Show the whole globe, with nothing chosen. */
    world() { city = null; roads = null; on.moved(null); go(8, lon, fit); },
    /** Fly to a city and land on its streets. */
    fly(c: Place) { city = c; roads = null; go(c.lat, c.lon, street); },
    streets(s: Scout, c: Place) {
      const m = makeCity(c), P = () => new Path2D(), r = { at: m, far: P(), mid: P(), big: P(), stops: s.places.slice(0, 14).map(p => { const w = toWorld(m, p.lat, p.lon); return [w.x, w.z] as [number, number]; }) };
      for (const q of s.roads) { const t = q.cls < 3 ? r.big : q.cls < 5 ? r.mid : r.far; t.moveTo(q.p[0], q.p[1]); for (let i = 2; i < q.p.length; i += 2) t.lineTo(q.p[i], q.p[i + 1]); } roads = r; draw();
    },
    state: () => ({ lat, lon, k, flying: !!fly }),
  };
}
