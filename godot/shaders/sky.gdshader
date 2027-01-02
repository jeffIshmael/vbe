shader_type spatial;
render_mode unshaded, cull_front, depth_draw_never, shadows_disabled;
uniform vec3 low : source_color;
uniform vec3 high : source_color;
varying vec3 p;
void vertex() { p = VERTEX; }
void fragment() { ALBEDO = mix(low, high, pow(clamp(normalize(p).y * 1.7, 0.0, 1.0), 0.55)); }
