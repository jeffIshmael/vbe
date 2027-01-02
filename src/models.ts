import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Sec = [z: number, y0: number, y1: number, w0: number, w1: number];
/** Skin a row of cross-sections. A car's nose points towards -z. */
function loft(sec: Sec[], color: number, caps = true) {
  const p: number[] = [], quad = (a: number[], b: number[], c: number[], d: number[]) => p.push(...a, ...c, ...b, ...a, ...d, ...c);
  const ring = ([z, y0, y1, w0, w1]: Sec) => [[-w0, y0, z], [-w0 * 1.01, y0 + (y1 - y0) * .55, z], [-w1, y1, z], [w1, y1, z], [w0 * 1.01, y0 + (y1 - y0) * .55, z], [w0, y0, z]];
  for (let i = 0; i < sec.length - 1; i++) { const a = ring(sec[i]), b = ring(sec[i + 1]); for (let k = 0; k < 5; k++) quad(a[k], a[k + 1], b[k + 1], b[k]); }
  if (caps) { const f = ring(sec[0]), b = ring(sec[sec.length - 1]); for (const [r, s] of [[f, 0], [b, 1]] as [number[][], number][]) for (let k = 1; k < 5; k++) s ? p.push(...r[0], ...r[k + 1], ...r[k]) : p.push(...r[0], ...r[k], ...r[k + 1]); }
  return paint(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3)), color);
}
function paint(g: THREE.BufferGeometry, color: number) {
  if (g.index) g = g.toNonIndexed(); g.deleteAttribute("uv"); g.computeVertexNormals(); const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const BOX = box;
const WHITE = 0xffffff, GLASS = 0x10141f, DARK = 0x14161c;
export interface CarParts { body: THREE.BufferGeometry; lights: THREE.BufferGeometry; wheels: [number, number][] }

function shape(kind: "sedan" | "van" | "kei" | "taxi" | "sports"): CarParts {
  const tall = kind === "van" || kind === "kei", L = kind === "kei" ? 1.7 : 2.25, W = kind === "kei" ? .74 : .9, low = kind === "sports", belt = tall ? 1.02 : low ? .74 : .88, roof = tall ? 1.85 : kind === "taxi" ? 1.62 : low ? 1.14 : 1.42;
  const g: THREE.BufferGeometry[] = [], hood = tall ? .98 : low ? .62 : .78, f = tall ? .3 : low ? 1.05 : .85;
  g.push(loft([[-L, .32, hood - .2, W * .86, W * .78], [-L + .22, .24, hood, W, W * .92], [-L + f + .35, .22, belt - .02, W, W * .94], [L - .75, .22, belt, W, W * .95], [L - .12, .26, tall ? belt : belt - .02, W, W * .9], [L, .36, belt - .16, W * .9, W * .82]], WHITE));
  const zf = -L + f + (tall ? .15 : .3), zr = tall ? L - .12 : L - .55, rf = zf + (tall ? .55 : .85), rr = tall ? zr - .18 : zr - .7;
  g.push(loft([[zf, belt - .04, belt, W * .92, W * .9], [rf, belt - .04, roof - .05, W * .93, W * .76], [rr, belt - .04, roof - .05, W * .93, W * .76], [zr, belt - .04, belt, W * .92, W * .9]], GLASS));
  g.push(loft([[rf - .1, roof - .07, roof - .03, W * .77, W * .7], [rf + .15, roof - .07, roof, W * .79, W * .7], [rr - .1, roof - .07, roof, W * .79, W * .7], [rr + .12, roof - .07, roof - .04, W * .77, W * .7]], WHITE));
  for (const s of [-1, 1]) { g.push(box(.06, roof - belt, .1, s * W * .85, (roof + belt) / 2 - .03, (rf + rr) / 2, WHITE)); g.push(box(.2, .13, .12, s * (W + .08), belt + .04, zf + .45, WHITE)); g.push(box(.03, .05, .2, s * (W + .005), belt - .16, .25, DARK)); }
  g.push(box(W * 1.75, .16, .08, 0, .33, -L - .01, DARK), box(W * 1.75, .16, .08, 0, .36, L + .01, DARK));
  if (low) { g.push(box(W * 1.7, .05, .34, 0, belt + .24, L - .16, WHITE)); for (const s of [-1, 1]) g.push(box(.06, .22, .2, s * W * .6, belt + .12, L - .16, DARK), box(.05, .1, 2.4, s * (W + .02), .3, .05, DARK)); }
  if (kind === "taxi") { g.push(box(.62, .06, .24, 0, roof + .02, -.1, DARK)); for (const s of [-1, 1]) g.push(box(.02, .1, 2.6, s * (W + .012), .56, .1, 0x1f7a4d)); }
  const l: THREE.BufferGeometry[] = []; for (const s of [-1, 1]) { l.push(box(.36, .12, .06, s * W * .68, hood - .2, -L + .02, 0xfff6dc), box(.34, .13, .06, s * W * .68, belt - .2, L - .02, 0xff1d1d)); }
  l.push(box(.4, .11, .02, 0, .52, L + .02, 0xc9d3dc));
  if (kind === "taxi") l.push(box(.56, .2, .2, 0, roof + .15, -.1, 0xffe9a8));
  return { body: mergeGeometries(g)!, lights: mergeGeometries(l)!, wheels: [[-L + .78, W], [L - .78, W]] };
}
export const SHAPES = { sedan: shape("sedan"), van: shape("van"), kei: shape("kei"), taxi: shape("taxi"), sports: shape("sports") };
export const bodyMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x55606f, emissive: 0x10131c });
export const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
export const wheelGeo = mergeGeometries([paint(new THREE.CylinderGeometry(.33, .33, .22, 14).rotateZ(Math.PI / 2), 0x0d0e12), paint(new THREE.CylinderGeometry(.2, .2, .235, 7).rotateZ(Math.PI / 2), 0xaab0ba)])!;

export class CarModel extends THREE.Group {
  body = new THREE.Group(); wheels: THREE.Group[] = []; beacon: THREE.Mesh[] = [];
  constructor(kind: keyof typeof SHAPES, color: THREE.ColorRepresentation, police = false) {
    super(); const s = SHAPES[kind]; const mat = bodyMat.clone(); mat.color.set(color); this.body.add(new THREE.Mesh(s.body, mat), new THREE.Mesh(s.lights, lightMat)); this.add(this.body);
    for (const [z, w] of s.wheels) for (const q of [-1, 1]) { const g = new THREE.Group(), m = new THREE.Mesh(wheelGeo, new THREE.MeshLambertMaterial({ vertexColors: true })); g.add(m); g.position.set(q * (w - .1), .33, z); this.wheels.push(g); this.add(g); }
    if (police) {
      this.body.add(new THREE.Mesh(mergeGeometries([box(1.83, .36, 4.3, 0, .42, 0, 0x101218), box(1.0, .05, .3, 0, 1.45, -.1, 0x101218)])!, new THREE.MeshLambertMaterial({ vertexColors: true })));
      for (const q of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.46, .15, .24), new THREE.MeshBasicMaterial({ color: 0xff1020 })); m.position.set(q * .27, 1.54, -.1); this.beacon.push(m); this.body.add(m); }
    }
    this.add(shadow());
  }
  pose(c: { x: number; z: number; yaw: number; steer: number; roll: number; pitch: number; wheel: number }) {
    this.position.set(c.x, 0, c.z); this.rotation.y = c.yaw; this.body.rotation.set(c.pitch, 0, c.roll);
    this.wheels.forEach((w, i) => { w.rotation.y = i < 2 ? -c.steer * .45 : 0; w.children[0].rotation.x = -c.wheel; });
  }
}
/** A stick between two points. */
const tube = (a: number[], b: number[], r: number, c: number, r2 = r) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A); return paint(new THREE.CylinderGeometry(r2, r, d.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...A.add(B).multiplyScalar(.5).toArray()), c); };
const ball = (r: number, x: number, y: number, z: number, c: number, sy = 1) => paint(new THREE.SphereGeometry(r, 12, 9).scale(1, sy, 1).translate(x, y, z), c);

/** Bicycle or motorbike with its rider. Carries a delivery box when there is something to deliver. */
export class BikeModel extends THREE.Group {
  body = new THREE.Group(); private wheels: THREE.Group[] = []; private legs: THREE.Mesh[] = []; private front = new THREE.Group();
  constructor(private motor: boolean, color: THREE.ColorRepresentation, box: boolean) {
    super(); const R = motor ? .34 : .36, base = motor ? .72 : .54, W = motor ? .07 : .026, lam = () => new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x15171c }), tint = lam(); tint.color.set(color);
    const g: THREE.BufferGeometry[] = [], k: THREE.BufferGeometry[] = [], f: THREE.BufferGeometry[] = [], seat = motor ? .82 : .96, hub = [0, R, base], crank = [0, .32, .06], head = [0, .84, -base + .2];
    if (motor) { g.push(loft([[-.34, .55, .86, .13, .15], [-.05, .45, .96, .19, .17], [.2, .5, .86, .16, .14], [.78, .72, .86, .13, .1]], WHITE)); k.push(BOX(.24, .26, .42, 0, .4, .02, 0x3a3d45), BOX(.26, .09, .62, 0, .87, .42, DARK), tube([.17, .3, .1], [.19, .42, .85], .05, 0xaab0ba)); }
    else { g.push(tube(crank, head, .024, WHITE), tube(crank, [0, .84, .2], .021, WHITE), tube([0, .8, .18], head, .021, WHITE)); for (const s of [-.05, .05]) g.push(tube([s, R, base], [s * .4, .8, .18], .012, WHITE), tube([s, R, base], [s, .32, .06], .012, WHITE)); k.push(BOX(.15, .05, .26, 0, seat - .03, .24, DARK), tube([0, .8, .19], [0, .93, .22], .016, DARK)); }
    f.push(tube([0, R, -base], head, motor ? .045 : .022, motor ? 0x9aa0aa : 0xdddddd), tube(head, [0, 1.02, head[2] + .06], .02, DARK), tube([-.3, 1.03, head[2] + .1], [.3, 1.03, head[2] + .1], .018, DARK)); if (motor) f.push(BOX(.2, .2, .1, 0, .9, head[2] - .1, 0xfff6dc));
    const coat = 0x2c3350, skin = 0x8a5a3c, hip = [0, seat + .1, .22], neck = [0, seat + .6, -.08];
    k.push(tube(hip, neck, .17, coat, .2), ball(.2, neck[0], neck[1], neck[2], coat, .8), ball(.125, 0, neck[1] + .22, neck[2] - .05, skin, 1.15)); for (const s of [-1, 1]) k.push(tube([s * .2, neck[1] - .02, neck[2]], [s * .3, neck[1] - .27, neck[2] - .1], .055, coat), tube([s * .3, neck[1] - .27, neck[2] - .1], [s * .27, 1.05, head[2] + .1], .045, skin));
    g.push(paint(new THREE.SphereGeometry(motor ? .185 : .16, 14, 8, 0, 6.3, 0, motor ? 2 : 1.6).translate(0, neck[1] + .25, neck[2] - .03), WHITE)); if (box) g.push(BOX(.5, .46, .44, 0, seat + (motor ? .4 : .42), .6, WHITE)), k.push(tube([0, seat, .2], [0, seat + .2, .6], .03, DARK)); k.push(BOX(.09, .06, .04, 0, seat - .1, motor ? .8 : .44, 0xff2020));
    this.body.add(new THREE.Mesh(mergeGeometries(g)!, tint), new THREE.Mesh(mergeGeometries(k)!, lam())); this.front.add(new THREE.Mesh(mergeGeometries(f)!, lam())); this.body.add(this.front); this.add(this.body);
    for (const z of [-base, base]) { const w = new THREE.Group(), parts = [paint(new THREE.TorusGeometry(R - W, W, 7, 22).rotateY(Math.PI / 2), 0x101116)]; for (let i = 0; i < (motor ? 5 : 8); i++) { const a = i / (motor ? 5 : 8) * Math.PI * 2; parts.push(tube([0, 0, 0], [0, Math.cos(a) * (R - W), Math.sin(a) * (R - W)], motor ? .02 : .005, 0xb8bec8)); } w.add(new THREE.Mesh(mergeGeometries(parts)!, lam())); w.position.set(0, R, z); this.wheels.push(w); this.body.add(w); }
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(paint(new THREE.CylinderGeometry(i ? .05 : .075, i ? .065 : .06, 1, 8), i ? 0x20242f : 0x3f4d7a), lam()); m.userData = { s, i }; this.legs.push(m); this.body.add(m); } this.userData = { hip }; void hub;
    const sh = shadow(); sh.scale.set(.5, 1, .5); this.add(sh);
  }
  pose(c: { x: number; z: number; yaw: number; steer: number; spin: number; vx: number; vz: number; wheel: number; pitch: number }) {
    this.position.set(c.x, 0, c.z); this.rotation.y = c.yaw; this.body.rotation.set(c.pitch * .5, 0, -Math.max(-.6, Math.min(.6, c.spin * Math.hypot(c.vx, c.vz) * .085))); this.front.rotation.y = -c.steer * .15; for (const w of this.wheels) w.rotation.x = -c.wheel;
    const up = new THREE.Vector3(0, 1, 0), hip = this.userData.hip as number[]; for (const m of this.legs) { const { s, i } = m.userData, a = c.wheel * .42 + (s > 0 ? Math.PI : 0), foot = this.motor ? new THREE.Vector3(s * .2, .32, .16) : new THREE.Vector3(s * .11, .32 + Math.cos(a) * .16, .06 - Math.sin(a) * .16), H = new THREE.Vector3(s * .1, hip[1], hip[2]), d = foot.clone().sub(H), l = Math.min(.84, d.length()), bend = Math.sqrt(Math.max(0, .43 * .43 - l * l / 4)), knee = H.clone().add(foot).multiplyScalar(.5).add(new THREE.Vector3(s * .04, bend * .45, -bend * .9)), A = i ? knee : H, B = i ? foot : knee, v = B.clone().sub(A); m.position.copy(A).add(B).multiplyScalar(.5); m.scale.y = v.length() + .04; m.quaternion.setFromUnitVectors(up, v.normalize().negate()); }
  }
}
export function tree() {
  const c = [0xffffff, 0xd2e0d0, 0xb4c8b6], g = [[0, 4.6, 0, 1.9], [.9, 3.9, .5, 1.35], [-.8, 4, -.5, 1.4]].map(([x, y, z, r], i) => paint(new THREE.IcosahedronGeometry(r, 1).scale(1, .92, 1).translate(x, y, z), c[i]));
  g.push(paint(new THREE.CylinderGeometry(.1, .16, 3.4, 5, 1, true).translate(0, 1.7, 0), 0x6a4a3a)); return mergeGeometries(g)!;
}
const shGeo = new THREE.PlaneGeometry(3, 6).rotateX(-Math.PI / 2);
const shMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: `varying vec2 u; void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `varying vec2 u; void main(){float d=max(abs(u.x)*1.02,abs(u.y));gl_FragColor=vec4(0.,0.,.02,.62*(1.-smoothstep(.55,1.,d)));}` });
export function shadow() { const m = new THREE.Mesh(shGeo, shMat); m.position.y = .02; m.renderOrder = 1; return m; }
export function headlights() {
  const g = new THREE.PlaneGeometry(17, 34).rotateX(-Math.PI / 2).translate(0, .03, -19), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `varying vec2 u; void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `varying vec2 u; void main(){float y=u.y,x=(u.x-.5)*2.,w=.12+y*.75;float a=exp(-pow((x-.05)/w,2.)*2.2)*smoothstep(0.,.05,y)*pow(1.-y,1.5);gl_FragColor=vec4(vec3(1.,.93,.78)*a*.5,1.);}` }));
  m.renderOrder = 0; m.frustumCulled = false; return m;
}
/** The parts of a bike and its rider, for the Godot game. The delivery box is always there; the game hides it when it is not needed. */
export function bikeParts(motor: boolean) {
  const b = new BikeModel(motor, 0xffffff, false), [tint, fixed, front] = b.body.children, geo = (o: THREE.Object3D) => (o as THREE.Mesh).geometry, seat = motor ? .82 : .96;
  return { body: geo(tint), fixed: geo(fixed), front: geo(front.children[0]), wheel: geo(b.body.children[3].children[0]), box: BOX(.5, .46, .44, 0, seat + (motor ? .4 : .42), .6, WHITE), thigh: paint(new THREE.CylinderGeometry(.075, .06, 1, 8), 0x3f4d7a), shin: paint(new THREE.CylinderGeometry(.05, .065, 1, 8), 0x20242f) };
}
