import * as THREE from "three";
import { World } from "./world";
import { makeCity } from "./city";
import { lookFor } from "./look";
import type { GameSpec } from "../shared/spec.js";
import { pack } from "./link";
import { ask, fail, goalText, openGame, plural, siteButtons } from "./open";
import { mmss, testDrive, TRIES } from "./test-drive";
import { weatherFx } from "./weather";
import { Traffic } from "./traffic";
import { Bot, Game } from "./game";
import { BikeModel, CarModel, headlights } from "./models";
import { Hud, $ } from "./hud";
import { Controls } from "./input";
import { Sound } from "./audio";
import { angDiff, yawOf } from "./car";

const q = new URLSearchParams(location.search), STEP = 1 / 120;

export async function boot() {
  const { spec, entry, gid } = await openGame();
  const city = makeCity(spec.city), look = lookFor(spec.time, spec.weather);

  let renderer: THREE.WebGLRenderer; try { renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>("view"), antialias: devicePixelRatio < 2, powerPreference: "high-performance" }); } catch { throw new Error("This game needs WebGL 2, which this browser does not have switched on."); }
  const controls = new Controls(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .4, 2600), hud = new Hud(), sound = new Sound();
  scene.fog = new THREE.Fog(look.fog, look.fogFar * .1, look.fogFar); scene.add(new THREE.HemisphereLight(new THREE.Color(look.fog).lerp(new THREE.Color(0xffffff), .55), look.ground, look.ambient)); const sun = new THREE.DirectionalLight(look.sun, look.sunPower * 1.6); sun.position.set(...look.sunAt); scene.add(sun);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color(look.fog) }, b: { value: new THREE.Color(look.skyTop) } }, vertexShader: `varying vec3 p; void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `uniform vec3 a,b; varying vec3 p; void main(){gl_FragColor=vec4(mix(a,b,pow(clamp(p.y*1.7,0.,1.),.55)),1.);\n#include <colorspace_fragment>\n}` })); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ depthWrite: false, uniforms: { g: { value: new THREE.Color(look.ground) }, f: { value: new THREE.Color(look.fog) }, r: { value: look.fogFar } }, vertexShader: `varying float d; void main(){vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}`, fragmentShader: `uniform vec3 g,f; uniform float r; varying float d; void main(){float t=clamp(d/r,0.,1.);gl_FragColor=vec4(mix(g,f,t*t*(3.-2.*t)),1.);\n#include <colorspace_fragment>\n}` })); ground.renderOrder = -9; ground.frustumCulled = false; scene.add(ground);

  const world = new World(city, look); scene.add(world.group); const at = world.toWorld(spec.start.lat, spec.start.lon);
  let ratio = Math.min(devicePixelRatio, controls.touch ? 1.75 : 2); world.range = Math.min(1, Math.max(.45, look.fogFar / 1500)); if (controls.touch) world.range *= .8; if (q.has("ratio")) ratio = +q.get("ratio")!;
  const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 1 ? 74 : 60; cam.updateProjectionMatrix(); }; addEventListener("resize", size); size();
  const need = world.update(at.x, at.z); await new Promise<void>((ok, no) => { const t0 = performance.now(), t = setInterval(() => { const m = world.update(at.x, at.z); $("fill").style.transform = `scaleX(${Math.max(.06, 1 - m / Math.max(1, need))})`; if (!m) { clearInterval(t); ok(); } else if (performance.now() - t0 > 60000) { clearInterval(t); no(new Error("The city map did not load. Check your connection, then reload.")); } }, 60); });

  const model = spec.car.model, bike = model === "bicycle" || model === "motorbike", me = bike ? new BikeModel(model === "motorbike", spec.car.color, spec.mission.type === "delivery") : new CarModel(model as "sedan", spec.car.color); if (look.lamp > 0) me.add(headlights()); scene.add(me); const rivals = [0xe8472f, 0x2f7de8, 0xf2f3f5].map(c => { const m = bike ? new BikeModel(model === "motorbike", c, false) : new CarModel("sports", c); m.visible = false; scene.add(m); return m; }), fx = spec.weather === "rain" || spec.weather === "snow" ? weatherFx(spec.weather, spec.time === "night" ? .55 : 1) : null; if (fx) scene.add(fx.mesh); const cops = [0, 1, 2].map(() => { const m = new CarModel("sedan", 0xf4f6f8, true); m.visible = false; scene.add(m); return m; });
  const traffic = new Traffic(world, Math.round(spec.traffic.density * (controls.touch ? 45 : 75))); scene.add(traffic.group);
  const glow = (color: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 60, 28, 1, true).translate(0, 30, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) }, t: { value: 0 } }, vertexShader: `varying float h; void main(){h=position.y/60.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `uniform vec3 c; uniform float t; varying float h; void main(){float a=pow(1.-h,3.)*.5+.5*exp(-h*60.)+.12*step(.86,fract(h*9.-t*.6))*(1.-h);gl_FragColor=vec4(c*a,1.);}` })); m.renderOrder = 6; m.frustumCulled = false; scene.add(m); return m; };
  const beam = glow(0xff5fa2), rider = new THREE.Group(); { const mat = new THREE.MeshLambertMaterial({ color: 0xff7db4, emissive: 0x5a1c38 }), b = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .75, 3, 8).translate(0, .85, 0), mat), h = new THREE.Mesh(new THREE.SphereGeometry(.18, 10, 8).translate(0, 1.62, 0), new THREE.MeshLambertMaterial({ color: 0xf0c8a4 })), a = new THREE.Mesh(new THREE.CapsuleGeometry(.07, .5, 2, 6).translate(0, .3, 0), mat); a.position.set(.28, 1.25, 0); rider.add(b, h, a); scene.add(rider); }
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1, .8, 1), new THREE.MeshLambertMaterial({ color: 0xd9a066, emissive: 0x4a3018 })); crate.visible = false; scene.add(crate);
  const rGeo = new THREE.BufferGeometry(), rPos = new Float32Array(400 * 6), rIdx: number[] = []; for (let i = 0; i < 399; i++) rIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); rGeo.setAttribute("position", new THREE.BufferAttribute(rPos, 3).setUsage(THREE.DynamicDrawUsage)); rGeo.setIndex(rIdx);
  const ribbon = new THREE.Mesh(rGeo, new THREE.MeshBasicMaterial({ color: 0x36e0c8, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: true })); ribbon.renderOrder = -5; ribbon.frustumCulled = false; scene.add(ribbon);

  let shot = "", best = -99; let game: Game, bot = new Bot(), playing = false, over = false, testing = false, camYaw = 0, seed = +(q.get("seed") ?? 0) || 1 + Math.floor(Math.random() * 1e6), clock = 0, acc = 0, shake = 0; const auto = q.has("bot");
  const reset = () => { game = new Game(spec, world, traffic, seed++); traffic.reset(game.car); camYaw = game.car.yaw; over = false; bot = new Bot(); hud.reset(); };
  const drawRoute = () => { const p = game.path; let n = 0; if (p && playing) for (let i = 0; i < p.x.length && n < 400; i++) { if (p.s[i] < game.along - 30 || p.s[i] > game.along + 700) continue; const a = Math.max(0, i - 1), b = Math.min(p.x.length - 1, i + 1), dx = p.x[b] - p.x[a], dz = p.z[b] - p.z[a], l = Math.hypot(dx, dz) || 1; rPos.set([p.x[i] - dz / l * 1.1, .02, p.z[i] + dx / l * 1.1, p.x[i] + dz / l * 1.1, .02, p.z[i] - dx / l * 1.1], n * 6); n++; } rGeo.setDrawRange(0, Math.max(0, n - 1) * 6); rGeo.attributes.position.needsUpdate = true; };
  const step = (dt: number) => { const i = auto ? bot.drive(game, dt) : controls.read(); game.step(dt, playing ? i : { throttle: 0, brake: 0, steer: 0, hand: false }); return i; };
  const look3 = new THREE.Vector3(); let camD = 7;
  const view = (dt: number, throttle: number) => {
    const c = game.car; clock += dt; world.update(c.x, c.z); me.pose(c); traffic.draw(); rivals.forEach((m, i) => { const r = game.rivals[i]; m.visible = !!r; if (r) m.pose(r.car); }); cops.forEach((m, i) => { const p = game.police[i]; m.visible = !!p; if (p) { m.pose(p.car); m.beacon.forEach((b, k) => { b.visible = Math.floor(clock * 7) % 2 === k; (b.material as THREE.MeshBasicMaterial).color.set(k ? 0x2a6bff : 0xff1a2e); }); } });
    beam.position.set(game.target.x, 0, game.target.z); (beam.material.uniforms.c.value as THREE.Color).set(game.phase === "pickup" ? 0xff5fa2 : 0x36e0c8); beam.material.uniforms.t.value = clock; beam.visible = playing; const s = game.target.spot; rider.visible = playing && game.phase === "pickup" && spec.mission.type === "taxi"; crate.visible = playing && game.phase === "pickup" && spec.mission.type === "delivery"; crate.position.set(game.target.x, 1 + Math.sin(clock * 3) * .15, game.target.z); crate.rotation.y = clock; if (s) { const w = s.edge.width / 2 + 1; rider.position.set(game.target.x + s.dz * w, 0, game.target.z - s.dx * w); } rider.rotation.y = yawOf(c.x - rider.position.x, c.z - rider.position.z); rider.children[2].rotation.z = -.5 + Math.sin(clock * 9) * .4; drawRoute();
    if (playing) { const back = c.speed < -2 ? c.yaw : Math.abs(c.speed) > 3 ? yawOf(c.vx, c.vz) : c.yaw; camYaw += angDiff(back - camYaw) * (1 - Math.exp(-dt * 5.5)); const v = Math.max(0, c.speed); shake = Math.max(0, shake - dt * 2.6); let D = (bike ? 4.9 : 6.6) + v * .055; for (let d = 2.5; d < D; d += .5) if (world.wall(c.x + Math.sin(camYaw) * d, c.z + Math.cos(camYaw) * d, .5)) { D = Math.max(2.6, d - .4); break; } camD += (D - camD) * (1 - Math.exp(-dt * (D < camD ? 14 : 3))); cam.position.set(c.x + Math.sin(camYaw) * camD + Math.sin(clock * 71) * shake * .16, 2.75 + (6.6 - Math.min(6.6, camD)) * .35 + Math.sin(clock * 83) * shake * .1, c.z + Math.cos(camYaw) * camD); look3.set(c.x - Math.sin(camYaw) * 6, 1.35, c.z - Math.cos(camYaw) * 6); }
    else { const a = clock * .1 + .6; cam.position.set(c.x + Math.sin(c.yaw + a) * 7.5, 1.9, c.z + Math.cos(c.yaw + a) * 7.5); const side = cam.aspect > 1.2 ? -2.6 : 0, r = c.yaw + a; look3.set(c.x + Math.cos(r) * side, innerWidth < 720 ? 2.6 : 1.5, c.z - Math.sin(r) * side); }
    cam.lookAt(look3); sky.position.copy(cam.position); ground.position.set(cam.position.x, 0, cam.position.z);
    if (!testing) for (const k of game.sounds.splice(0)) { sound.play(k); if (k === "crash" || k === "bump") shake = k === "crash" ? 1 : .45; }
    if (fx) fx.tick(clock, cam.position, c.vx, c.vz);
    if (testing) game.sounds.length = 0; else if (playing) { hud.update(game, dt, camYaw); let cop = 1e9; for (const p of game.police) cop = Math.min(cop, Math.hypot(p.car.x - c.x, p.car.z - c.z)); sound.tick(c.speed, model === "bicycle" ? -1 : throttle, c.slip, cop, clock); if (!over && (game.phase === "won" || game.phase === "lost")) finish(); }
    renderer.render(scene, cam);
  };
  const m = spec.mission;
  const finish = () => { over = true; sound.quiet(); const won = game.phase === "won", left = plural(Math.ceil(game.left), "second"); setTimeout(() => {
    playing = false; document.body.dataset.mode = "end"; $("result").textContent = won ? { taxi: "Shift complete", delivery: "All delivered", race: "You won", escape: "You got away" }[m.type] : { time: "Time's up", caught: "Caught", beaten: "Beaten to it" }[game.loss];
    $("sum").textContent = won ? spec.winText : spec.loseText; const how = game.pays ? `${game.cash(game.money)} of ${game.cash(m.target!)}` : m.type === "race" ? `${game.done} of ${game.total} checkpoints` : `${game.done} of ${game.total} hideouts`;
    $("facts").textContent = `${how}${won ? ` with ${left} left` : ""} · ${(game.stats.metres / 1000).toFixed(1)} km driven · top speed ${Math.round(game.stats.top * 3.6)} km/h · ${game.stats.crashes === 1 ? "1 crash" : game.stats.crashes + " crashes"}`; $("again").focus(); }, 1100); };
  const play = () => { if (gid && !auto) ask("games", { do: "play", id: gid }).catch(() => {}); sound.start(); if (game.time > 0) reset(); playing = true; document.body.dataset.mode = "play"; (document.activeElement as HTMLElement)?.blur(); };
  $("go").onclick = play; $("again").onclick = () => { reset(); play(); }; $("mute").onclick = () => { sound.mute(!sound.muted); $("mute").setAttribute("aria-pressed", String(sound.muted)); $("mute").textContent = sound.muted ? "Sound off" : "Sound on"; $("mute").blur(); };

  siteButtons(spec, entry, () => controls.touch);

  // Watch the frame rate and trade sharpness, then view distance, to keep it smooth.
  let slow = 0, fps = 60, frames = 0, sumT = 0, last = performance.now(); const showFps = q.has("stats"); $("fps").hidden = !showFps;
  const tune = (dt: number) => { frames++; sumT += dt; if (sumT < 1) return; fps = frames / sumT; frames = 0; sumT = 0; if (showFps) $("fps").textContent = `${Math.round(fps)} fps · ${(renderer.info.render.triangles / 1e6).toFixed(2)}M triangles · ${renderer.info.render.calls} calls · scale ${ratio.toFixed(2)} · view ${world.range.toFixed(2)}`; if (q.has("ratio") || document.hidden) return; slow = fps < 42 ? slow + 1 : 0; if (slow >= 2) { slow = 0; if (ratio > .8) { ratio = Math.max(.75, ratio * .82); size(); } else if (world.range > .5) world.range -= .15; } };
  /** Photograph the drive from the front when the street looks good. The best picture becomes the game's cover. */
  const picture = () => {
    const c = game.car, f = bike ? 3.9 : 6.4, rx = -c.fz, rz = c.fx; if (c.speed < 5 || c.slip > 2.5) return;
    for (const s of [1, -1]) {
      const px = c.x + c.fx * f + rx * s * f * .42, pz = c.z + c.fz * f + rz * s * f * .42; let score = 3, clear = true; for (let d = 0; d < f; d += .8) if (world.wall(px + (c.x - px) * d / f, pz + (c.z - pz) * d / f, .7)) clear = false; if (!clear || traffic.cars.some(n => n.on && Math.hypot(n.x - px, n.z - pz) < 4.5)) continue;
      for (let b = 4; b < 60; b += 7) { if (world.wall(c.x - c.fx * b, c.z - c.fz * b, 2)) score -= .6; for (const w of [9, 14, 20]) for (const k of [1, -1]) if (world.wall(c.x - c.fx * b + rx * w * k, c.z - c.fz * b + rz * w * k, 3)) score += 1 / (1 + b / 40); } if (game.police.some(p => Math.hypot(p.car.x - c.x, p.car.z - c.z) < 30) || game.rivals.some(r => Math.hypot(r.car.x - c.x, r.car.z - c.z) < 25)) score += 6; if (score <= best + .3) continue;
      best = score; const off = [beam, ribbon, rider, crate], was = off.map(o => o.visible), r0 = ratio; off.forEach(o => o.visible = false); ratio = 1; renderer.setPixelRatio(1); renderer.setSize(880, 550, false); cam.aspect = 1.6; cam.fov = 48; cam.updateProjectionMatrix(); cam.position.set(px, bike ? 1.05 : .95, pz); cam.lookAt(c.x - rx * s * .7, bike ? 1.35 : 1.5, c.z - rz * s * .7); sky.position.copy(cam.position); renderer.render(scene, cam); shot = renderer.domElement.toDataURL("image/jpeg", .82); off.forEach((o, i) => o.visible = was[i]); ratio = r0; size(); view(.001, 0); // redraws the drive, because resizing wiped the screen
    }
  };
  if (!spec.tested) {
    document.body.dataset.mode = "test"; testing = playing = true; let prev = performance.now(), snapped = 0; game = new Game(spec, world, traffic, 1); camYaw = game.car.yaw;
    const r = await testDrive(spec, world, traffic, (g, n, th) => { if (game !== g) { game = g; camYaw = g.car.yaw; } const now = performance.now(); $("spent").textContent = entry?.used ? `${entry.used} credits used` : ""; $("try").textContent = n === 1 ? "A test driver is playing it first" : `Made it fairer. Test drive ${n} of ${TRIES}`; $("tried").textContent = `${mmss(g.time)} driven · ${g.pays ? `${g.cash(g.money)} of ${g.cash(g.total)}` : `${g.done} of ${g.total} ${m.type === "race" ? "checkpoints" : "hideouts"}`} · next: ${g.target.name}`; view(Math.min(.2, (now - prev) / 1000 * 3), th); if (Math.abs(g.time - snapped) > 1.2) { snapped = g.time; picture(); } prev = now; });
    console.info(r.log.join("\n"));
    if (r.ok) { // a short photo drive, so slow computers get a good cover too
      $("tried").textContent = "Taking the cover picture"; game = new Game({ ...r.spec }, world, traffic, 1); traffic.reset(game.car); const cam0 = new Bot(), t0 = performance.now();
      while (!game.over && game.time < 150 && (!shot ? performance.now() - t0 < 20000 : performance.now() - t0 < 5000)) { for (let i = 0; i < 40; i++) { game.step(STEP, cam0.drive(game, STEP)); if (i % 20 === 0) world.update(game.car.x, game.car.z); } game.sounds.length = 0; view(.01, 0); picture(); await new Promise(f => setTimeout(f, 0)); }
    }
    testing = playing = false; if (!r.ok) { const sorry = "Our test driver could not win this game in three tries, so we stopped here."; if (gid) { await ask("games", { do: "failed", id: gid }); throw new Error(sorry + " Your credits are back. Try a different prompt."); } throw new Error(sorry + " Try a different prompt."); } Object.assign(spec, r.spec); Object.assign(m, r.spec.mission); spec.mission = m; if (gid) { $("tried").textContent = "Saving your game"; await ask("games", { do: "ready", id: gid, spec, cover: shot.split(",")[1] }); if (entry) entry.status = "ready"; } else history.replaceState(null, "", "#" + await pack(spec)); $("proof").textContent = r.log.join(" "); $("proof").hidden = false;
  }
  goalText(spec);
  reset(); $("load").hidden = true; $("ready").hidden = false; document.body.dataset.mode = "start"; const api = { game: () => game, spec, shot: () => shot,  world, traffic, renderer, play, reset, step, view, cam, fps: () => fps, manual: false }; (window as unknown as { vbegame: typeof api }).vbegame = api;
  renderer.setAnimationLoop(now => { if (api.manual) return; const dt = Math.min(.1, (now - last) / 1000); last = now; acc += dt; let th = 0; if (playing) while (acc >= STEP) { th = step(STEP).throttle; acc -= STEP; } else acc = 0; view(dt, th); tune(dt); }); if (auto) play();
}
