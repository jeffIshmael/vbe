import type { GameSpec } from "../shared/spec.js";
import { Bot, Game } from "./game";
import type { Traffic } from "./traffic";
import type { World } from "./world";

export const TRIES = 3, MARGIN = [1.9, 1.65, 1.45, 1.3, 1.18]; // spare time a player gets over the test driver, by difficulty
const STEP = 1 / 60, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
export interface Report { ok: boolean; spec: GameSpec; tries: number; seconds: number; log: string[] }
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

/**
 * A driver plays the new game at high speed before anyone else does. When it loses, the game is made fairer and it tries again.
 * When it wins, the clock is set from how long the drive really took.
 */
export async function testDrive(first: GameSpec, world: World, traffic: Traffic, show: (g: Game, attempt: number, throttle: number) => void): Promise<Report> {
  let spec = structuredClone(first), seconds = 0; const log: string[] = [], money = spec.mission.type === "taxi" || spec.mission.type === "delivery", margin = MARGIN[Math.round(spec.mission.difficulty) - 1];
  for (let n = 1; n <= TRIES; n++) {
    const trial = structuredClone(spec); trial.mission.timeLimitSec = 900;
    const g = new Game(trial, world, traffic, n * 101), bot = new Bot(), cap = money ? 720 : 900; traffic.reset(g.car); let drawn = 0, cost = 0, k = 0;
    while (!g.over && g.time < cap) {
      const t0 = performance.now(); let th = 0;
      while (!g.over && performance.now() - t0 < 24) { const i = bot.drive(g, STEP); th = i.throttle; g.step(STEP, i); if (++k % 20 === 0 && world.update(g.car.x, g.car.z)) { const s0 = performance.now(); while (world.update(g.car.x, g.car.z)) { if (performance.now() - s0 > 45000) throw new Error("The city map stopped loading. Check your connection, then reload."); await wait(30); } break; } }
      if (performance.now() - drawn > Math.max(60, cost * 3)) { const r0 = performance.now(); show(g, n, th); drawn = performance.now(); cost = drawn - r0; } g.sounds.length = 0; await wait(0);
    }
    const m = spec.mission, asked = first.mission.timeLimitSec; seconds = g.time;
    if (g.phase === "won") {
      // a longer drive than the player asked for gets cut short at a stop the driver has already proven
      const least = money ? 2 : 3; let end = g.marks.length; while (end > least && g.marks[end - 1].t > asked * 1.1 && g.marks[end - 2].place === 1) end--; const cut = g.marks[end - 1]; if (end < g.marks.length) { if (money) m.target = cut.money; else m.places.length = end; }
      m.timeLimitSec = Math.round(Math.max(60, Math.min(900, cut.t * margin + 12 - (money ? m.bonusSec! * (end - 1) : 0))) / 5) * 5; spec.tested = true;
      log.push(`Test drive ${n}: won in ${mmss(cut.t)}. Players get ${mmss(m.timeLimitSec)}.`); return { ok: true, spec, tries: n, seconds, log };
    }
    if (money) { if (g.money > 0) { const u = 10 ** Math.max(0, Math.floor(Math.log10(g.money)) - 1); m.target = Math.max(1, Math.floor(g.money * .8 / u) * u); } else m.maxKm = Math.max(m.minKm! + .5, m.maxKm! * .7); log.push(`Test drive ${n}: took too long. Lowered the goal.`); }
    else if (g.loss === "beaten") { m.rivalSpeedKmh = Math.max(30, Math.round(m.rivalSpeedKmh! * .8)); log.push(`Test drive ${n}: a rival won. Slowed the rivals down.`); }
    else if (g.loss === "caught") { spec.police.topSpeedKmh = Math.max(40, Math.round(spec.police.topSpeedKmh * .82)); spec.police.cars = Math.max(1, spec.police.cars - 1); log.push(`Test drive ${n}: the police won. Eased them off.`); }
    else { if (m.places.length > 2) m.places.splice(Math.min(g.done, m.places.length - 1), 1); log.push(`Test drive ${n}: could not reach ${g.target.name}. Took that stop out.`); }
  }
  return { ok: false, spec, tries: TRIES, seconds, log };
}
