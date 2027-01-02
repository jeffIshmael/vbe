global uniform vec3 fog_color : source_color;
global uniform float fog_far;
vec3 fogged(vec3 c, float d) { float f = clamp(d / fog_far, 0.0, 1.0); return mix(c, fog_color, f * f * (3.0 - 2.0 * f)); }
