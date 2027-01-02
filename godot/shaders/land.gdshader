shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;
#include "fog.gdshaderinc"
// The ground, parks and water. UV.x: 0 is water, 1 is a park, 2 is plain ground.
uniform vec3 water : source_color;
uniform vec3 grass : source_color;
uniform vec3 ground : source_color;
varying float kind;
varying vec2 xz;
varying float d;
void vertex() { kind = UV.x; xz = VERTEX.xz; d = -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z; }
void fragment() {
	float r = sin(xz.x * 0.6 + sin(xz.y * 0.35) * 2.0) * sin(xz.y * 0.9);
	ALBEDO = fogged(kind < 0.5 ? water * (1.0 + 0.22 * r) + fog_color * 0.12 : kind < 1.5 ? grass * (1.0 + 0.12 * r) : ground, d);
}
