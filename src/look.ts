/** Colours and light levels for each time of day a spec can ask for. */
export interface Look { skyTop: number; fog: number; ground: number; grass: number; water: number; road: number; walk: number; tree: number; ambient: number; sun: number; sunAt: [number, number, number]; sunPower: number; lit: number; lamp: number; wall: [number, number, number]; fogFar: number }
export const LOOKS: Record<"night" | "dusk" | "day", Look> = {
  night: { skyTop: 0x050a1c, fog: 0x1c2547, ground: 0x272b3b, grass: 0x10281f, water: 0x0a1a3a, road: 0x1d202c, walk: 0x343849, tree: 0x2b5a45, ambient: 2.2, sun: 0x8fa8ff, sunAt: [-.5, .8, .3], sunPower: .9, lit: 1, lamp: 1, wall: [.045, .052, .095], fogFar: 1500 },
  dusk: { skyTop: 0x2b2a63, fog: 0xe08a6d, ground: 0x4a4456, grass: 0x3a5540, water: 0x7a5f86, road: 0x3a3947, walk: 0x6a6272, tree: 0x4c6b46, ambient: 2, sun: 0xffa36b, sunAt: [-.8, .35, .1], sunPower: 2.2, lit: .7, lamp: .6, wall: [.26, .19, .22], fogFar: 1700 },
  day: { skyTop: 0x3f8fe0, fog: 0xc4dcef, ground: 0x9a9c98, grass: 0x6fa054, water: 0x4c8fc0, road: 0x55585f, walk: 0xb0aea8, tree: 0x4e8a3e, ambient: 2.6, sun: 0xfff1d6, sunAt: [-.5, .8, .35], sunPower: 2.4, lit: 0, lamp: 0, wall: [.62, .6, .56], fogFar: 2000 },
};
/** A time of day with weather laid over it. */
export function lookFor(time: "night" | "dusk" | "day", weather: "clear" | "rain" | "fog" | "snow"): Look {
  const l = { ...LOOKS[time] }; if (weather === "clear") return l;
  const mix = (a: number, b: number, t: number) => { let o = 0; for (const s of [16, 8, 0]) { const x = (a >> s) & 255, y = (b >> s) & 255; o |= Math.round(x + (y - x) * t) << s; } return o; };
  const grey = time === "night" ? 0x1b2236 : time === "dusk" ? 0x8d7a80 : 0xaab4bd; l.fog = mix(l.fog, grey, .8); l.skyTop = mix(l.skyTop, grey, weather === "fog" ? .95 : .7); l.sunPower *= .35; l.lit = Math.max(l.lit, time === "day" ? .25 : 0); l.lamp = Math.max(l.lamp, time === "day" ? .25 : 0);
  if (weather === "rain") { l.fogFar *= .6; l.road = mix(l.road, 0x000814, .4); l.walk = mix(l.walk, 0x000814, .25); l.ambient *= .85; }
  if (weather === "fog") l.fogFar *= .32;
  if (weather === "snow") { const w = time === "night" ? 0x5c6684 : 0xe6ebf2; l.fogFar *= .55; l.ground = mix(l.ground, w, .85); l.grass = mix(l.grass, w, .9); l.walk = mix(l.walk, w, .8); l.road = mix(l.road, w, .22); l.tree = mix(l.tree, w, .55); }
  return l;
}
