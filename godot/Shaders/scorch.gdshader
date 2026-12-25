shader_type spatial;
// What a fire leaves on the stone: soot, with an edge that glows until it has cooled.
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled;
uniform float heat = 1.0;
uniform float fade = 1.0;
uniform float seed = 0.0;
uniform vec4 tint : source_color = vec4(1.0, 0.35, 0.08, 1.0);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float rough = noise(p * 3.0 + seed) * 0.6 + noise(p * 8.0 + seed) * 0.4;
	float d = length(p) + (rough - 0.5) * 0.7;
	float soot = smoothstep(0.95, 0.1, d) * smoothstep(1.0, 0.8, length(p));
	// Thin glowing threads, dying from the outside in.
	float thread = smoothstep(0.075, 0.0, abs(noise(p * 6.0 + seed * 3.0) - 0.5)) * smoothstep(0.2 + heat * 0.75, 0.0, d);
	float ember = thread * heat;
	ALBEDO = mix(vec3(0.02, 0.017, 0.016), tint.rgb * 2.6, ember);
	ALPHA = clamp(soot * 0.6 + ember * 0.9, 0.0, 1.0) * fade;
}
