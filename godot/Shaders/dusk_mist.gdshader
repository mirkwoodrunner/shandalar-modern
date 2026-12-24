shader_type spatial;
// A bank of mist on the water, standing upright and facing the viewer.
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, cull_disabled, fog_disabled;
#include "dusk.gdshaderinc"
uniform vec4 tint : source_color = vec4(0.62, 0.42, 0.5, 0.5);
uniform float seed = 0.0;

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float puff = fbm(vec2(UV.x * 5.0 + seed + TIME * 0.02, UV.y * 1.6 + seed));
	float shape = smoothstep(1.0, 0.3, abs(p.x)) * smoothstep(-0.9, 0.7, p.y + (puff - 0.5) * 1.5) * smoothstep(1.0, 0.75, p.y);
	ALBEDO = tint.rgb;
	ALPHA = shape * tint.a * (0.45 + puff * 0.8);
}
