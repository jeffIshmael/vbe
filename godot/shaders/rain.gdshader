shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, skip_vertex_transform;
// Rain in a box that follows the camera. UV.x is 1 at the upper end of a drop.
// Kept apart from snow: Godot draws every mesh as dots when its shader sets POINT_SIZE.
uniform vec3 color : source_color;
uniform vec3 eye;
uniform vec3 drift;
uniform float clock;
varying float a;
void vertex() {
	vec3 S = vec3(44.0, 22.0, 44.0), q = VERTEX;
	q.y -= clock * 21.0; q.x += clock * 2.0;
	q = mod(q - eye + S * 0.5, S) - S * 0.5 + eye + UV.x * (vec3(-0.05, 0.55, 0.0) - drift * 0.018);
	VERTEX = (VIEW_MATRIX * vec4(q, 1.0)).xyz; a = (1.0 - smoothstep(14.0, 22.0, length(VERTEX))) * 0.34;
}
void fragment() { ALBEDO = color; ALPHA = a; }
