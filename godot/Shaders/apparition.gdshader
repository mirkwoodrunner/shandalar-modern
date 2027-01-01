shader_type spatial;
// A creature that stands over its card for a moment. It glows where it comes out of the card, and dissolves into light.
render_mode depth_prepass_alpha;
uniform vec4 tint : source_color = vec4(1.0, 0.9, 0.7, 1.0);
uniform float gone = 0.0; // 0 is all there, 1 has faded away
uniform float birth = 1.0; // How strongly the edge at the card glows
uniform float ground = 0.0; // The height of the card
uniform float smoky = 0.0; // Up to this height over the card it breaks up into rising smoke
varying vec3 place;

float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
	vec3 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	vec4 a = vec4(hash(i), hash(i + vec3(1, 0, 0)), hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)));
	vec4 b = vec4(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)));
	vec4 m = mix(a, b, f.z);
	return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y);
}

void vertex() { place = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	// From the card upwards.
	float left = (noise(place * 13.0) * 0.6 + noise(place * 31.0) * 0.4) * 0.45 + clamp((place.y - ground) / 2.2, 0.0, 1.0) * 0.55 - gone * 0.95;
	if (left < 0.0) discard;
	vec3 c = COLOR.rgb;
	if (smoky > 0.0) {
		float solid = clamp((place.y - ground) / smoky, 0.0, 1.0);
		vec3 drift = vec3(0.0, TIME * 1.5, 0.0);
		if (noise(place * 7.0 - drift) * 0.7 + noise(place * 17.0 - drift * 2.0) * 0.3 > solid * 1.2 - 0.04) discard;
		c = mix(vec3(0.1, 0.07, 0.08), c, solid);
	}
	ALBEDO = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, lessThan(c, vec3(0.04045))) * 0.82;
	ROUGHNESS = 0.7;
	float rim = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0);
	float edge = smoothstep(0.2, 0.0, left) * step(0.001, gone);
	float low = exp(-max(place.y - ground, 0.0) * 9.0) * birth;
	EMISSION = tint.rgb * (rim * (0.1 + gone) + edge * 1.4 + low * 1.2);
	ALPHA = 1.0;
}
