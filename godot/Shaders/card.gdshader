shader_type spatial;
// A card. One quad that is a full card in the hand and a cropped tile on the table.
render_mode cull_disabled, specular_schlick_ggx;

uniform sampler2D face : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform sampler2D tile : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform sampler2D back : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform float tile_mix = 0.0;
uniform vec2 size = vec2(1.0, 1.4);
uniform float radius = 0.055;
uniform float dim = 0.0;
uniform vec4 flash : source_color = vec4(1.0, 1.0, 1.0, 0.0);
uniform float burn = 0.0;
uniform float gleam = 0.0; // A band of light crosses the card while this goes from 0 to 1.
uniform vec3 burn_color : source_color = vec3(1.0, 0.45, 0.1);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void fragment() {
	vec2 p = (UV - 0.5) * size;
	vec2 q = abs(p) - size * 0.5 + radius;
	if (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) > radius) discard;

	vec3 color;
	if (FRONT_FACING) color = mix(texture(face, UV).rgb, texture(tile, UV).rgb, smoothstep(0.35, 0.65, tile_mix));
	else color = texture(back, vec2(1.0 - UV.x, UV.y)).rgb;

	float glow = 0.0;
	if (burn > 0.0) {
		// Burns from the bottom up, with a ragged edge.
		float n = noise(UV * 7.0) * 0.6 + noise(UV * 19.0) * 0.4;
		float edge = n * 0.55 + (1.0 - UV.y) * 0.45 - burn * 1.25 + 0.12;
		if (edge < 0.0) discard;
		glow = 1.0 - smoothstep(0.0, 0.13, edge);
		color = mix(color, vec3(0.02), smoothstep(0.3, 0.0, edge) * 0.8);
	}
	color *= 1.0 - dim * 0.5;
	ALBEDO = mix(color, flash.rgb, flash.a) * 0.54;
	EMISSION = color * 0.32 + flash.rgb * flash.a * 1.2 + burn_color * glow * 5.0;
	if (gleam > 0.0 && gleam < 1.0) {
		float band = (UV.x * 0.62 + UV.y * 0.38 - gleam * 1.7 + 0.35) * 7.0;
		vec3 sheen = 0.55 + 0.45 * cos(vec3(0.0, 2.1, 4.2) + band * 1.6);
		EMISSION += mix(vec3(1.0, 0.95, 0.82), sheen, 0.4) * exp(-band * band) * (0.22 + dot(color, vec3(0.33)) * 0.8);
	}
	ROUGHNESS = 0.55;
	SPECULAR = 0.25;
	if (!FRONT_FACING) NORMAL = -NORMAL;
}
