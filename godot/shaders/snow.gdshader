shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, skip_vertex_transform;
// Snowflakes in a box that follows the camera.
uniform vec3 color : source_color;
uniform vec3 eye;
uniform vec3 drift;
uniform float clock;
varying float a;
void vertex() {
	vec3 S = vec3(44.0, 22.0, 44.0), q = VERTEX;
	q.y -= clock * 2.2; q.x += sin(clock * 0.7 + VERTEX.z) * 0.8; q.z += cos(clock * 0.6 + VERTEX.x) * 0.8;
	q = mod(q - eye + S * 0.5, S) - S * 0.5 + eye;
	VERTEX = (VIEW_MATRIX * vec4(q, 1.0)).xyz; a = (1.0 - smoothstep(14.0, 22.0, length(VERTEX))) * 0.85; POINT_SIZE = clamp(95.0 / -VERTEX.z, 1.5, 9.0);
}
void fragment() { ALBEDO = color; ALPHA = a * (1.0 - step(0.5, length(POINT_COORD - 0.5))); }
