shader_type spatial;
render_mode unshaded, cull_front, shadows_disabled;
#include "fog.gdshaderinc"
// Every building in the city: windows, lit rooms, shop fronts and signs, all drawn from each building's own number.
uniform vec3 wall;
uniform vec3 sun : source_color;
uniform float sun_power;
uniform vec3 sun_at;
uniform float lit;
varying vec3 p;
varying flat vec3 n;
varying flat float seed;
varying flat float high;
varying float d;
float h1(vec2 q2) { vec3 q = fract(vec3(q2.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void vertex() {
	p = VERTEX; seed = CUSTOM0.x; high = CUSTOM0.y;
	n = vec3(CUSTOM0.z, abs(CUSTOM0.z) + abs(CUSTOM0.w) < 0.1 ? 1.0 : 0.0, CUSTOM0.w);
	d = -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z;
}
void fragment() {
	float s1 = h1(vec2(seed, 3.0)), s2 = h1(vec2(seed, 9.0)), s3 = h1(vec2(seed, 17.0));
	vec3 tint = mix(vec3(0.82, 0.9, 1.12), vec3(1.16, 1.0, 0.86), s1) * (0.7 + 0.6 * s2);
	vec3 c = wall * tint * (0.62 + 0.38 * n.y) + wall * sun * sun_power * 0.4 * max(dot(n, sun_at), 0.0);
	if (n.y < 0.5) {
		float u = dot(p.xz, vec2(-n.z, n.x)), v = p.y, shop = step(v, 3.9);
		vec2 size = vec2(mix(1.8, 4.2, s2), mix(3.1, 3.8, s1)), g = vec2(u, v - 3.9) / size, id = floor(g), f = fract(g);
		float px = max(fwidth(g.x), fwidth(g.y)); vec2 w = vec2(mix(0.18, 0.04, s3), 0.2);
		float e = px * 0.7 + 0.01; vec2 a = smoothstep(w - e, w + e, f) * (1.0 - smoothstep(1.0 - w - e, 1.0 - w + e, f)); float win = a.x * a.y * (1.0 - shop) * step(v, high - 0.7);
		float r = h1(id + seed * 7.0), office = step(16.0, high), floor_on = step(0.42, h1(vec2(id.y, seed + 2.0)));
		float on = mix(step(0.72, r), floor_on * step(0.25, r), office), soft = clamp(px * 1.3 - 0.25, 0.0, 1.0); on = mix(on, mix(0.28, 0.42, office), soft); win = mix(win, 0.5 * (1.0 - shop), soft);
		vec3 lamp = mix(vec3(1.0, 0.72, 0.38), mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.92, 0.74), h1(id.yx + seed)), mix(0.25, 0.8, office)) * (0.45 + 0.75 * h1(id + 3.1));
		c = mix(c, mix(wall * 0.45, fog_color * 0.55, 0.5), win * 0.75); c += lamp * win * on * lit * 0.95;
		float bay = floor(u / 4.6), q = h1(vec2(bay, seed + 40.0)), open = step(0.5, q) * shop;
		vec3 sign_c = q > 0.92 ? vec3(1.0, 0.2, 0.28) : q > 0.84 ? vec3(0.2, 0.95, 0.7) : q > 0.76 ? vec3(0.25, 0.6, 1.0) : vec3(1.0, 0.8, 0.5);
		float fu = fract(u / 4.6), panel = smoothstep(0.04, 0.08, fu) * (1.0 - smoothstep(0.92, 0.96, fu)), near = 1.0 - smoothstep(120.0, 420.0, d);
		c += sign_c * open * panel * lit * (v > 2.9 ? 1.15 : 0.42 * step(0.35, v)) * mix(0.35, 1.0, near);
		c = mix(c, c * mix(0.55, 1.0, step(2.9, v)), shop * panel * (1.0 - lit) * step(0.35, v) * 0.8);
		float sb = floor(u / 9.0), sq = h1(vec2(sb, seed + 71.0)), sx = fract(u / 9.0) * 9.0, top = min(high - 1.5, 6.0 + sq * 16.0);
		float blade = step(0.7, sq) * step(1.0, sx) * step(sx, 2.3) * step(4.8, v) * step(v, top) * step(9.0, high), glyph = step(0.25, fract(v / 1.35)) * 0.55 + 0.45;
		c = mix(c, mix(sign_c.zxy, sign_c, s3) * glyph * 1.25 * lit + c * (1.0 - lit), blade * mix(0.5, 1.0, near) * min(lit, 1.0));
		c += vec3(1.0, 0.62, 0.3) * exp(-v * 0.22) * 0.06 * lit;
	} else { c *= 0.8 + 0.25 * h1(floor(p.xz * 0.5)); }
	ALBEDO = fogged(c, d);
}
