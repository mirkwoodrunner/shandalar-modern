shader_type spatial;
// The table: dark flagstones, warm on the player's side and cold on the opponent's.
uniform vec3 near_tint : source_color = vec3(0.50, 0.36, 0.31);
uniform vec3 far_tint : source_color = vec3(0.42, 0.45, 0.52);
uniform float heat = 0.0;
varying vec3 world;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
	float v = 0.0, a = 0.5;
	for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
	return v;
}
float ring(float d, float r, float w) { return smoothstep(w, 0.0, abs(d - r)); }

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 p = world.xz;
	vec2 slab = p / vec2(2.7, 1.9);
	slab.x += step(1.0, mod(floor(slab.y), 2.0)) * 0.5;
	vec2 cell = floor(slab), f = fract(slab);
	float wobble = (noise(p * 3.0) - 0.5) * 0.035;
	vec2 to_edge = min(f, 1.0 - f) * vec2(2.7, 1.9);
	float joint = smoothstep(0.015, 0.075, min(to_edge.x, to_edge.y) + wobble);
	float grain = fbm(p * 1.6 + hash(cell) * 40.0);
	float fine = fbm(p * 9.0);
	float side = smoothstep(-1.1, 1.1, p.y + (noise(p * 0.9) - 0.5));
	vec3 tint = mix(far_tint, near_tint, side);
	vec3 stone = tint * (0.10 + grain * 0.17 + hash(cell + 3.0) * 0.045) * (0.75 + fine * 0.5);
	float vein = smoothstep(0.035, 0.0, abs(fbm(p * 1.1 + 7.0) - 0.47));
	stone = mix(stone * 0.35, stone, joint);

	// Inlaid metal: the line between the players and the ring at its centre.
	float d = length(p * vec2(1.0, 1.25) - vec2(0.0, -0.2));
	float inlay = ring(d, 1.55, 0.022) + ring(d, 1.72, 0.010);
	inlay += smoothstep(0.020, 0.0, abs(p.y + 0.16)) * step(1.72, d) * smoothstep(7.4, 5.5, abs(p.x));
	inlay = clamp(inlay, 0.0, 1.0) * (0.55 + 0.45 * fine);
	ALBEDO = mix(stone, vec3(0.62, 0.45, 0.20), inlay);
	METALLIC = inlay * 0.85;
	ROUGHNESS = mix(0.68 + fine * 0.25, 0.32, inlay);
	SPECULAR = 0.4;
	EMISSION = vec3(1.0, 0.28, 0.05) * vein * side * (0.03 + 0.025 * sin(TIME * 0.9 + p.x) + heat * 2.4) * joint
		+ vec3(1.0, 0.7, 0.3) * inlay * 0.05;
}
