shader_type spatial;
// The outline of light around a card that can act, or that is a legal target.
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;

uniform vec4 color : source_color = vec4(0.3, 0.7, 1.0, 1.0);
uniform vec2 card = vec2(1.0, 1.4);
uniform vec2 size = vec2(1.6, 2.0);
uniform float strength = 0.0;

void fragment() {
	vec2 p = (UV - 0.5) * size;
	vec2 q = abs(p) - card * 0.5 + 0.055;
	float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.055;
	float line = smoothstep(0.045, 0.0, abs(d - 0.012));
	float halo = exp(-max(d, 0.0) * 17.0) * smoothstep(0.3, 0.12, d);
	float pulse = 0.82 + 0.18 * sin(TIME * 3.4 + atan(p.y, p.x) * 2.0);
	ALBEDO = color.rgb * (line * 1.8 + halo * 1.1) * pulse * strength * step(-0.02, d);
	ALPHA = clamp((line + halo) * strength, 0.0, 1.0) * step(-0.02, d);
}
