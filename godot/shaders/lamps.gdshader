shader_type spatial;
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled;
uniform float power;
uniform float tall = 720.0;
varying float fade;
void vertex() { float d = -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z; POINT_SIZE = clamp(tall * 4.6 / max(d, 1.0), 1.0, 64.0); fade = 1.0 - smoothstep(500.0, 1300.0, d); }
void fragment() { float r = length(POINT_COORD - 0.5) * 2.0; ALBEDO = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.86, 0.62), smoothstep(0.35, 0.0, r)); ALPHA = (smoothstep(0.24, 0.0, r) + 0.16 * pow(max(0.0, 1.0 - r), 2.0)) * power * fade; }
