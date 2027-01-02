shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled;
// Soft shapes on the road. mode 0: the shadow under a vehicle. mode 1: headlights.
uniform int mode = 0;
void fragment() {
	if (mode == 0) { vec2 u = UV * 2.0 - 1.0; ALBEDO = vec3(0.0, 0.0, 0.01); ALPHA = 0.62 * (1.0 - smoothstep(0.55, 1.0, max(abs(u.x) * 1.02, abs(u.y)))); }
	else { float y = 1.0 - UV.y, w = 0.12 + y * 0.75, x = ((UV.x - 0.5) * 2.0) / w; ALBEDO = vec3(1.0, 0.93, 0.78); ALPHA = exp(-x * x * 2.2) * smoothstep(0.0, 0.05, y) * pow(1.0 - y, 1.5) * 0.28; }
}
