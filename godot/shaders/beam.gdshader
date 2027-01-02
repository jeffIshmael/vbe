shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
uniform vec3 color : source_color;
varying float h;
void vertex() { h = VERTEX.y / 60.0; }
void fragment() { ALBEDO = color; ALPHA = pow(1.0 - h, 3.0) * 0.5 + 0.5 * exp(-h * 60.0) + 0.12 * step(0.86, fract(h * 9.0 - TIME * 0.6)) * (1.0 - h); }
