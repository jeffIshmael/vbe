import * as THREE from "three";
/** Rain or snow in a box that follows the camera. */
export function weatherFx(kind: "rain" | "snow", light: number) {
  const n = kind === "rain" ? 2200 : 2600, S = 44, H = 22, rain = kind === "rain", per = rain ? 2 : 1, p = new Float32Array(n * per * 3), e = new Float32Array(n * per);
  for (let i = 0; i < n; i++) { const v = [Math.random() * S, Math.random() * H, Math.random() * S]; for (let k = 0; k < per; k++) { p.set(v, (i * per + k) * 3); e[i * per + k] = k; } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("e", new THREE.BufferAttribute(e, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new THREE.Vector3() }, v: { value: new THREE.Vector3() }, col: { value: new THREE.Color(rain ? 0x9fb4d8 : 0xffffff).multiplyScalar(light) } },
    vertexShader: `attribute float e; uniform float t; uniform vec3 c,v; varying float a; void main(){ vec3 S=vec3(${S}.,${H}.,${S}.), q=position; ${rain ? "q.y-=t*21.; q.x+=t*2.;" : "q.y-=t*2.2; q.x+=sin(t*.7+position.z)*.8; q.z+=cos(t*.6+position.x)*.8;"} q=mod(q-c+S*.5,S)-S*.5+c; ${rain ? "q+=e*(vec3(-.05,.55,0.)-v*.018);" : ""} vec4 m=viewMatrix*vec4(q,1.); a=(1.-smoothstep(14.,22.,length(m.xyz)))*${rain ? ".34" : ".85"}; gl_PointSize=clamp(95./-m.z,1.5,9.); gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform vec3 col; varying float a; void main(){ ${rain ? "" : "if(length(gl_PointCoord-.5)>.5) discard;"} gl_FragColor=vec4(col,a); }` });
  const o = rain ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 8;
  return { mesh: o, tick(t: number, cam: THREE.Vector3, vx: number, vz: number) { m.uniforms.t.value = t; m.uniforms.c.value.copy(cam); m.uniforms.v.value.set(vx, 0, vz); } };
}
