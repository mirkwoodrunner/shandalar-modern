shader_type spatial;
// The stroke of a blade or a claw, from left to right.
render_mode unshaded, blend_add, depth_test_disabled, depth_draw_never, shadows_disabled, cull_disabled;
uniform vec4 tint : source_color = vec4(1.0);
uniform float time = 0.0; // 0 to 1

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float taper = 1.0 - p.x * p.x;
	float d = p.y + 0.42 * taper - 0.2;
	float wide = 0.30 * taper * taper + 0.001;
	// Sharp on the outside, soft behind.
	float body = smoothstep(-wide * 0.25, 0.0, d) * smoothstep(wide, 0.0, d);
	float edge = smoothstep(wide * 0.3, 0.0, abs(d)) * taper;
	float head = time * 3.4 - 1.0;
	float shown = smoothstep(head, head - 0.12, p.x) * smoothstep(head - 2.6, head - 1.2, p.x);
	ALBEDO = (tint.rgb * body * 1.5 + vec3(1.0, 0.97, 0.9) * edge * 1.8) * shown * tint.a;
	ALPHA = clamp((body + edge) * shown * tint.a, 0.0, 1.0);
}
