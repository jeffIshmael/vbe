shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;
#include "fog.gdshaderinc"
// Road surface, lane marks, crossings and pavements. CUSTOM0: metres from the middle, metres along, half width, kind of lane. UV: metres to each end.
uniform vec3 road : source_color;
uniform vec3 walk : source_color;
uniform float lamps;
varying vec4 a;
varying vec2 b;
varying vec2 xz;
varying float d;
float h(vec2 q) { return fract(sin(dot(q, vec2(12.99, 78.23))) * 43758.5); }
float line(float x, float w) { float e = fwidth(x) * 0.8 + 0.005; return (1.0 - smoothstep(w - e, w + e, abs(x))) * min(1.0, w / e * 0.9); }
void vertex() { a = CUSTOM0; b = UV; xz = VERTEX.xz; d = -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z; }
void fragment() {
	float x = a.x, s = a.y, hw = a.z, lane = a.w, pave = step(lane, -0.5); vec3 c = mix(road, walk, pave); c *= 0.94 + 0.12 * h(floor(xz * 3.0));
	float near = min(b.x, b.y), clear = smoothstep(hw + 3.0, hw + 4.0, near) * (1.0 - pave);
	float dash = smoothstep(0.0, 0.08, fract(s / 10.0)) * (1.0 - smoothstep(0.5, 0.58, fract(s / 10.0))); dash = mix(dash, 0.5, clamp(fwidth(s) * 0.4, 0.0, 1.0));
	float m = 0.0; if (lane > 0.9) { m = line(abs(x) - hw + 0.45, 0.07) * 0.7; if (lane < 1.5) m = max(m, line(x, 0.09) * (hw > 6.0 ? 1.0 : dash)); else m = max(m, line(x, 0.08) * dash); if (hw > 6.0 && lane < 1.5) m = max(m, line(abs(x) - hw * 0.5, 0.07) * dash); }
	float zebra = step(3.2, hw) * (1.0 - pave) * step(0.5, lane) * smoothstep(hw + 0.4, hw + 0.5, near) * (1.0 - smoothstep(hw + 3.1, hw + 3.2, near)) * step(abs(x), hw - 0.6) * step(0.5, fract(x / 1.1)); zebra *= 1.0 - clamp(fwidth(x) * 0.8, 0.0, 1.0);
	c = mix(c, vec3(0.72, 0.73, 0.76) * mix(0.62, 1.0, 1.0 - lamps), max(m * clear, zebra * 0.8));
	float q = abs(fract(s / 34.0) - 0.5) * 34.0, side = max(abs(x) - hw * 0.4, 0.0), pool = exp(-q * q * 0.012) * exp(-side * side * 0.02); c += vec3(1.0, 0.74, 0.5) * pool * lamps * mix(0.075, 0.06, pave);
	ALBEDO = fogged(c + vec3(1.0, 0.8, 0.65) * 0.006 * lamps, d);
}
