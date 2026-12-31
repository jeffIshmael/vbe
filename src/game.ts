import type { GameSpec } from "../shared/spec.js";
import type { World } from "./world";
import { pathAt, pathSnap, type Path, type Spot } from "./graph";
import { Car, Driver, yawOf, type Input } from "./car";
import type { Traffic } from "./traffic";

export type Phase = "pickup" | "drop" | "race" | "run" | "won" | "lost";
export interface Target { x: number; z: number; name: string; spot: Spot | null }
export type Note = { kind: "info" | "good" | "bad"; text: string };
interface Rival { car: Car; driver: Driver; path: Path | null; leg: number; think: number; left: number; done: number }
export type Loss = "time" | "caught" | "beaten";
export const REACH = 11, GATE = 17;
const WET = { clear: 1, fog: 1, rain: .84, snow: .7 };

/** Runs one spec: the job, the clock, police, rivals, winning and losing. Has no graphics, so the test driver can run it on its own. */
export class Game {
  car: Car; police: { car: Car; driver: Driver; path: Path | null; think: number }[] = []; rivals: Rival[] = []; phase: Phase; left: number; money = 0; done = 0; hold = 0; fare = 0; place = 1; loss: Loss = "time"; stops: Target[] = [];
  target!: Target; path: Path | null = null; along = 0; private replan = 0; chase = 0; private calm = 0; private rest = 0; bust = 0; time = 0; notes: Note[] = []; sounds: string[] = []; stats = { crashes: 0, top: 0, metres: 0, busts: 0 };
  marks: { t: number; money: number; place: number }[] = []; readonly bustAt: number; readonly bike: boolean; readonly pays: boolean; readonly total: number; private rng: number; private used: string[] = []; private hitCool = 0; private lostFor = 0;

  constructor(public spec: GameSpec, public world: World, public traffic: Traffic, seed = 1) {
    const c = spec.car, m = spec.mission; this.pays = m.type === "taxi" || m.type === "delivery"; this.phase = this.pays ? "pickup" : m.type === "race" ? "race" : "run"; this.total = this.pays ? m.target! : m.places.length; this.bustAt = m.type === "escape" ? 4.2 - m.difficulty * .4 : 2.2;
    this.bike = c.model === "bicycle" || c.model === "motorbike"; this.car = new Car({ top: c.topSpeedKmh / 3.6, accel: c.acceleration, grip: c.grip * WET[spec.weather], bike: this.bike }); this.left = m.timeLimitSec; this.rng = (seed * 7919 + 13) % 2147483647;
    const at = world.toWorld(spec.start.lat, spec.start.lon), ok = (r: number) => world.graph.snap(at.x, at.z, e => e.route && e.cls > 0 && e.cls < (r < 400 ? 6 : 8) && e.len > 25, r), s = ok(300) ?? ok(700) ?? world.graph.snap(at.x, at.z, e => e.route, 900); if (!s) throw new Error("There are no streets to drive on at the start of this game.");
    this.put(this.car, s, 0); this.stops = this.pays ? [] : m.places.map(p => ({ ...world.toWorld(p.lat, p.lon), name: p.name, spot: null })); this.next(); if (!this.pays) this.face();
    if (m.type === "race") for (let i = 0; i < m.rivals!; i++) { const car = new Car({ top: m.rivalSpeedKmh! / 3.6 * 1.25, accel: c.acceleration * .95, grip: this.car.spec.grip, bike: this.bike }); this.put(car, world.graph.snap(this.car.x, this.car.z, e => e.route)!, 0); const back = 7 * (i + 1), side = i % 2 ? 1.6 : -1.6; car.place(this.car.x - this.car.fx * back - this.car.fz * side, this.car.z - this.car.fz * back + this.car.fx * side, this.car.yaw); this.rivals.push({ car, driver: new Driver(), path: null, leg: 0, think: i * .2, left: 1e9, done: 0 }); }
    if (m.type === "escape") this.rest = 4;
  }
  private rnd() { return (this.rng = (this.rng * 16807) % 2147483647) / 2147483647; }
  private put(car: Car, s: Spot, back: number) { const e = s.edge, p = this.world.graph.at(e, Math.max(0, Math.min(e.len, s.s - back))), side = this.world.city.driveSide === "left" ? 1 : -1, off = e.oneway ? 0 : e.width * .23 * side; car.place(p.x + p.dz * off, p.z - p.dx * off, yawOf(p.dx, p.dz)); }
  /** Point the car along its first route. */
  private face() { if (!this.path) return; const p = pathAt(this.path, 9), side = this.world.city.driveSide === "left" ? 1.4 : -1.4, q = pathAt(this.path, 0); this.car.place(q.x + p.dz * side, q.z - p.dx * side, yawOf(p.x - q.x, p.z - q.z)); }
  private say(kind: Note["kind"], text: string) { this.notes.push({ kind, text }); }
  private spotNear(x: number, z: number) { return this.world.graph.snap(x, z, e => e.route && e.cls > 0 && e.cls < 6 && e.len > 8, 200) ?? this.world.graph.snap(x, z, e => e.route, 400); }
  cash(n: number) { return this.spec.mission.currency + n.toLocaleString("en"); }

  private next() {
    const m = this.spec.mission;
    if (!this.pays) { this.set(this.stops[this.done], null); return; }
    const waiting = m.type === "taxi" ? "your next passenger" : m.cargo;
    if (this.phase === "pickup") { // someone waves from a street a short drive away
      for (let i = 0; i < 60; i++) { const a = this.rnd() * 6.283, r = 170 + this.rnd() * 200, s = this.spotNear(this.car.x + Math.cos(a) * r, this.car.z + Math.sin(a) * r); if (!s) continue; const d = Math.hypot(s.x - this.car.x, s.z - this.car.z); if (d < 130 || d > 480) continue; const t = { x: s.x, z: s.z, name: waiting, spot: null as Spot | null }, p = this.plan(t); if (!p?.complete || p.len > (i < 40 ? d * 1.6 : 900)) continue; this.set(t, p); return; }
      const s = this.world.graph.snap(this.car.x, this.car.z, e => e.route, 400) ?? this.world.graph.snap(this.car.x, this.car.z)!; this.set({ x: s.x, z: s.z, name: waiting, spot: s }, null);
    } else {
      const all = m.places.map(p => ({ ...this.world.toWorld(p.lat, p.lon), name: p.name })), d = (p: { x: number; z: number }) => Math.hypot(p.x - this.car.x, p.z - this.car.z) / 1000;
      let ok = all.filter(p => d(p) >= m.minKm! && d(p) <= m.maxKm! && !this.used.includes(p.name)); if (!ok.length) { this.used = []; ok = all.filter(p => d(p) >= m.minKm!).sort((a, b) => d(a) - d(b)).slice(0, 3); } if (!ok.length) ok = [...all].sort((a, b) => d(b) - d(a)).slice(0, 2);
      // one-way streets can turn a short hop into a long detour, so judge places by the real route
      let pick: { t: Target; path: Path | null; len: number } | null = null;
      for (const p of ok.sort(() => this.rnd() - .5).slice(0, 7)) { const t = { x: p.x, z: p.z, name: p.name, spot: null as Spot | null }, path = this.plan(t), len = path?.complete ? path.len : 9e3; if (!pick || len < pick.len) pick = { t, path, len }; if (len <= m.maxKm! * 1150) break; }
      const p = pick!.t; this.used.push(p.name); this.set(p, pick!.path); const km = Math.min(m.maxKm! * 1.6, (this.path?.len ?? d(p) * 1300) / 1000), raw = m.baseFare! + m.farePerKm! * km, unit = 10 ** Math.max(0, Math.floor(Math.log10(raw || 1)) - 1); this.fare = Math.max(1, Math.round(raw / unit) * unit);
    }
  }
  private set(t: Target, p: Path | null) { this.target = t; this.path = p ?? this.plan(t); this.along = 0; }
  private plan(t: Omit<Target, "name">, car = this.car): Path | null { const g = this.world.graph, s = g.snap(car.x, car.z, e => e.route); if (!s) return null; const heading = [car.fx, car.fz] as const;
    if (t.spot) return g.route(s, t, ...heading); const near = this.spotNear(t.x, t.z); if (!near) return g.route(s, t, ...heading);
    // either side of a divided road will do, so take whichever is quicker to reach
    const spots = [near]; for (const e of g.near(near.x, near.z, 0)) { if (!e.route || e.cls > 5 || e.len < 8 || e === near.edge) continue; const o = g.snap(near.x, near.z, q => q === e, 0); if (o && o.dist < 38 && Math.abs(o.dx * near.dx + o.dz * near.dz) > .85 && spots.length < 4) spots.push(o); }
    let best: Path | null = null; for (const o of spots) { const p = g.route(s, { x: o.x, z: o.z, spot: o }, ...heading); if (p && (!best || (p.complete && (!best.complete || p.len < best.len)))) { best = p; t.spot = o; t.x = o.x; t.z = o.z; } } return best; }
  private end(won: boolean, why: Loss = "time") { this.phase = won ? "won" : "lost"; this.loss = why; this.police = []; this.chase = 0; this.sounds.push(won ? "win" : "lose"); }
  get over() { return this.phase === "won" || this.phase === "lost"; }

  step(dt: number, input: Input) {
    if (this.over) { this.car.step(dt, { throttle: 0, brake: this.car.speed > .5 ? .6 : 0, steer: 0, hand: false }, this.world); return; }
    this.time += dt; this.left -= dt; const c = this.car, w = this.world, near = w.graph.snap(c.x, c.z), off = near ? Math.max(0, near.dist - near.edge.width / 2 - 2.5) : 50;
    c.step(dt, input, w, off > 0 ? .55 : 0); this.stats.top = Math.max(this.stats.top, c.speed); this.stats.metres += Math.abs(c.speed) * dt; this.hitCool -= dt;
    let crash = c.impact; crash = Math.max(crash, this.traffic.step(dt, c, [...this.police, ...this.rivals].map(p => p.car)));
    if (crash > 3.5 && this.hitCool < 0) { this.hitCool = .6; this.stats.crashes++; this.sounds.push(crash > 9 ? "crash" : "bump"); if (crash > 10 && this.done >= this.spec.police.startAfter && this.spec.police.cars && !this.police.length && this.rest <= 0) this.startChase("The police saw that crash."); }
    // leaving the road network by a long way means water, rail yards or the edge of the map
    if (off > 45 || w.out(c.x, c.z) > w.city.radius - 60) { if ((this.lostFor += dt) > 1.2) { this.lostFor = 0; const s = w.graph.snap(c.x, c.z, e => e.route, 600); if (s) { this.put(c, s, 0); this.say("info", "Back on the road."); this.replan = 0; } } } else this.lostFor = 0;

    if (this.path) { const q = pathSnap(this.path, c.x, c.z, this.along); this.along = q.s; this.replan -= dt; if (this.replan <= 0 && (q.dist > 28 || (!this.path.complete && this.path.len - this.along < 500))) { this.replan = 1.2; this.target.spot = this.path.complete ? this.target.spot : null; this.path = this.plan(this.target) ?? this.path; this.along = 0; } } else if ((this.replan -= dt) <= 0) { this.replan = 1.2; this.path = this.plan(this.target); this.along = 0; }

    const gap = Math.hypot(c.x - this.target.x, c.z - this.target.z);
    if (!this.pays) { if (gap < GATE) this.arrive(); } else if (gap < REACH && Math.abs(c.speed) < 4.5) { if ((this.hold += dt) > .55) this.arrive(); } else this.hold = Math.max(0, this.hold - dt * 2);
    if (this.over) return; this.cops(dt); this.race(dt); if (this.over) return;
    if (this.pays && this.money >= this.total) this.end(true); else if (this.left <= 0) { this.left = 0; this.end(false); }
  }
  private arrive() {
    this.hold = 0; const m = this.spec.mission, P = this.spec.police;
    if (!this.pays) {
      this.done++; this.marks.push({ t: this.time, money: 0, place: this.place }); this.sounds.push("cash"); if (this.done >= this.total) { if (m.type === "race" && this.place > 1) this.end(false, "beaten"); else this.end(true); return; }
      if (m.type === "escape") { this.police = []; this.chase = 0; this.bust = 0; this.rest = 7; this.say("good", `They lost you at ${this.target.name}. Keep moving.`); } else { this.say("good", this.done === this.total - 1 ? "Last checkpoint ahead" : `Checkpoint ${this.done} of ${this.total}`); if (P.cars && this.done === Math.max(1, P.startAfter)) this.startChase("The police are after you."); }
      this.next(); return;
    }
    if (this.phase === "pickup") { this.phase = "drop"; this.next(); this.sounds.push("door"); this.say("info", m.type === "taxi" ? `“${this.target.name}, please.”` : `Take ${m.cargo} to ${this.target.name}.`); if (this.done >= P.startAfter && P.cars && !this.police.length && this.rest <= 0) this.startChase("The police are after you."); return; }
    this.money += this.fare; this.done++; this.marks.push({ t: this.time, money: this.money, place: 1 }); this.left += m.bonusSec!; this.sounds.push("cash"); this.say("good", `${m.type === "taxi" ? "Fare paid" : "Delivered"}: ${this.cash(this.fare)}${m.bonusSec ? `, plus ${m.bonusSec} seconds` : ""}`); this.phase = "pickup"; this.next();
  }
  private startChase(why: string) {
    const p = this.spec.police; this.police = []; this.calm = 0; this.bust = 0;
    for (let i = 0; i < p.cars; i++) { const car = new Car({ top: p.topSpeedKmh / 3.6, accel: 7.5, grip: 10 * WET[this.spec.weather] }); if (this.behind(car, 95 + i * 45)) this.police.push({ car, driver: new Driver(), path: null, think: i * .3 }); }
    if (this.police.length) { this.chase = .01; this.say("bad", why); this.sounds.push("siren"); }
  }
  private behind(car: Car, r: number) {
    const c = this.car; for (let i = 0; i < 24; i++) { const a = yawOf(-c.fx, -c.fz) + (this.rnd() - .5) * (1 + i * .22), s = this.world.graph.snap(c.x - Math.sin(a) * r, c.z - Math.cos(a) * r, e => e.route && e.cls < 7, 100); if (!s || Math.hypot(s.x - c.x, s.z - c.z) < 60) continue; this.put(car, s, 0); if (!s.edge.oneway && (c.x - car.x) * car.fx + (c.z - car.z) * car.fz < 0) car.yaw += Math.PI; if (this.world.wall(car.x, car.z, 1.2)) continue; return true; } return false;
  }
  /** Two cars touching. */
  private rub(k: Car, sound = true) { const c = this.car, R = c.r + k.r - .04; for (const a of [c.o, -c.o]) for (const b of [k.o, -k.o]) { const dx = c.x + c.fx * a - k.x - k.fx * b, dz = c.z + c.fz * a - k.z - k.fz * b, q = Math.hypot(dx, dz) || .01; if (q < R) { const vx = k.vx, vz = k.vz; if (c.push(dx / q, dz / q, (R - q) / 2, a, .1, vx, vz) > 4 && this.hitCool < 0 && sound) { this.hitCool = .6; this.sounds.push("bump"); } k.push(-dx / q, -dz / q, (R - q) / 2, b, .1, c.vx, c.vz); } } }
  private cops(dt: number) {
    this.rest -= dt; const flee = this.spec.mission.type === "escape"; if (!this.police.length) { if (flee && this.rest <= 0) { this.startChase(this.done ? "They found you again." : "Here they come. Go!"); this.rest = 1; } return; } this.chase += dt; const c = this.car; let close = 1e9;
    for (const p of this.police) {
      const k = p.car, d = Math.hypot(k.x - c.x, k.z - c.z); close = Math.min(close, d); p.think -= dt;
      if (d < 26) { p.driver.aim(k, c.x + c.vx * .35, c.z + c.vz * .35, dt); p.driver.pace(k.speed, Math.max(9, c.speed + d * .35 + 1.5)); p.path = null; }
      else { if (p.think <= 0 || !p.path) { p.think = .9 + this.rnd() * .5; const s = this.world.graph.snap(k.x, k.z, e => e.route), t = this.world.graph.snap(c.x, c.z, e => e.route); p.path = s && t ? this.world.graph.route(s, { x: t.x, z: t.z, spot: t }, k.fx, k.fz) : null; p.driver.s = 0; } if (p.path) p.driver.follow(k, p.path, dt, k.spec.top, false, 1); }
      k.step(dt, p.driver.input, this.world); this.rub(k); if (d > 330 && this.behind(k, 170)) p.path = null;
    }
    this.calm = close > 130 ? this.calm + dt : Math.max(0, this.calm - dt * 2);
    if (!flee && (this.calm > 5 || this.chase > 55)) { this.police = []; this.chase = 0; this.rest = 14; this.say("good", "You lost the police."); return; }
    this.bust = close < 7.5 && Math.abs(c.speed) < 2.5 && this.hold <= 0 ? this.bust + dt : Math.max(0, this.bust - dt);
    if (this.bust > this.bustAt) {
      this.stats.busts++; this.police = []; this.chase = 0; this.rest = 18; this.bust = 0; this.sounds.push("bust"); if (flee) { this.end(false, "caught"); return; }
      if (!this.pays) { this.left -= 10; this.say("bad", "Pulled over. That cost you 10 seconds."); return; } const f = Math.min(this.money, this.spec.police.fine); this.money -= f; this.say("bad", f ? `Pulled over. Fine: ${this.cash(f)}` : "Pulled over. Off with a warning.");
    }
  }
  private race(dt: number) {
    if (!this.rivals.length) return; const mine = this.done * 1e5 - this.toGo(), pace = this.spec.mission.rivalSpeedKmh! / 3.6; this.place = 1; let i = 0;
    for (const r of this.rivals) {
      const k = r.car, lane = [2.2, -2.2, 0][i++ % 3]; if (r.done) { this.place++; k.step(dt, { throttle: 0, brake: k.speed > .5 ? 1 : 0, steer: 0, hand: false }, this.world); continue; }
      const t = this.stops[r.leg]; r.think -= dt; if (!r.path || (r.think <= 0 && (!r.path.complete || pathSnap(r.path, k.x, k.z, r.driver.s).dist > 25))) { r.think = 1.5; r.path = this.plan({ ...t, spot: null }, k); r.driver.s = 0; }
      if (r.path) { r.left = Math.max(0, r.path.len - r.driver.s) + (r.path.complete ? 0 : Math.hypot(r.path.x.at(-1)! - t.x, r.path.z.at(-1)! - t.z)); const lead = (r.leg * 1e5 - r.left) - mine, near = r.leg === this.done ? lead : Math.sign(lead) * 400; r.driver.follow(k, r.path, dt, pace * Math.max(.72, Math.min(1.22, 1 - near / 900)), false, lane); } else r.driver.pace(k.speed, 0);
      k.step(dt, r.driver.input, this.world); this.rub(k); const e = r.path?.complete ? { x: r.path.x.at(-1)!, z: r.path.z.at(-1)! } : t; if (Math.hypot(k.x - e.x, k.z - e.z) < GATE) { r.leg++; r.path = null; r.driver.s = 0; if (r.leg >= this.total) { r.done = this.time; if (this.rivals.filter(q => q.done).length === 1) this.say("bad", "A rival has finished."); } }
      if (r.leg * 1e5 - r.left > mine) this.place++;
    }
    if (this.rivals.some(r => r.done && this.time - r.done > 12)) this.end(false, "beaten");
  }
  /** Metres left on the current route. */
  toGo() { const p = this.path; return p ? Math.max(0, p.len - this.along) + (p.complete ? 0 : Math.hypot(this.target.x - p.x.at(-1)!, this.target.z - p.z.at(-1)!)) : Math.hypot(this.car.x - this.target.x, this.car.z - this.target.z); }
  /** Direction of the next turn, for the arrow on screen. */
  guide() { const c = this.car; if (this.path) { const p = pathAt(this.path, this.along + 22); if (this.path.len - this.along > 30) return yawOf(p.x - c.x, p.z - c.z); } return yawOf(this.target.x - c.x, this.target.z - c.z); }
}

/** Plays the game by itself. Every new game has to be won by this driver before anyone else plays it. */
export class Bot {
  d = new Driver(); private lane = 1.7; private side = 1.7; private last: Path | null = null;
  drive(g: Game, dt: number): Input {
    if (!g.path) return { throttle: 0, brake: 1, steer: 0, hand: false }; if (g.path !== this.last) { this.last = g.path; this.d.s = 0; }
    const c = g.car, left = Math.hypot(c.x - g.target.x, c.z - g.target.z), at = pathAt(g.path, g.along + 4), v = Math.max(0, c.speed), k = g.world.city.driveSide === "left" ? 1 : -1, lanes = [1.7 * k, -1.7 * k, 4.6 * k, -4.6 * k];
    // look along the route for slower cars and pick the clearest side to pass on
    const others = [...g.traffic.cars.filter(n => n.on), ...g.rivals.map(r => r.car)], wide = (g.world.graph.snap(c.x, c.z)?.edge.width ?? 0) >= 12;
    const cost = lanes.map((lane, i) => { let t = i * 3; for (const n of others) { const dx = n.x - c.x, dz = n.z - c.z, f = dx * at.dx + dz * at.dz; if (f < -3 || f > 14 + v * 1.6) continue; const r = (n.x - at.x) * at.dz - (n.z - at.z) * at.dx; if (Math.abs(r - lane) < 2.4) t += 60 - f; } if (i > 1 && !wide) t += 40; return t + Math.abs(lane - this.lane) * 1.5; });
    const best = cost.indexOf(Math.min(...cost)); this.lane = lanes[best]; this.side += Math.max(-dt * 5, Math.min(dt * 5, this.lane - this.side));
    const stop = g.pays; this.d.follow(c, g.path, dt, cost[best] > 45 ? 11 : 28, stop && g.path.complete, left < 30 ? 0 : this.side); if (stop && left < REACH - 2) { this.d.input.throttle = 0; this.d.input.brake = g.car.speed > .5 ? 1 : 0; } return this.d.input;
  }
}
