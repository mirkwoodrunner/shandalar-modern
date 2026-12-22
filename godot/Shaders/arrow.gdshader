shader_type spatial;
// Targeting arrow. Light runs along it towards the target.
render_mode unshaded, blend_add, depth_test_disabled, depth_draw_never, cull_disabled, shadows_disabled;
uniform vec4 color : source_color = vec4(1.0, 0.35, 0.12, 1.0);
uniform float fade = 1.0;

void fragment() {
	float across = 1.0 - abs(UV.x * 2.0 - 1.0);
	float flow = 0.5 + 0.5 * sin((UV.y * 9.0 - TIME * 2.2 + abs(UV.x - 0.5) * 1.6) * 6.2831);
	float body = smoothstep(0.0, 0.35, across);
	ALBEDO = color.rgb * (0.55 + flow * 0.9 + pow(across, 4.0) * 0.7) * fade;
	ALPHA = body * smoothstep(0.0, 0.08, UV.y) * fade;
}
