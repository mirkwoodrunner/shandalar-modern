shader_type spatial;
// The table: dark flagstones, warm on the player's side and cold on the opponent's.
uniform vec3 near_tint : source_color = vec3(0.50, 0.36, 0.31);
uniform vec3 far_tint : source_color = vec3(0.42, 0.45, 0.52);
uniform float heat = 0.0;
// Light that runs outwards through the joints between the stones: where from (x, z), how far it is, how strong.
uniform vec4 waves[4];
uniform vec4 wave_colors[4] : source_color;
uniform float turn = 0.0; // Whose turn it is: 1 for the player, -1 for the opponent.
uniform vec3 near_magic : source_color = vec3(1.0, 0.45, 0.18);
uniform vec3 far_magic : source_color = vec3(0.6, 0.72, 1.0);
varying vec3 world;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
	float v = 0.0, a = 0.5;
	for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8)) * p * 2.03 + 11.7; a *= 0.5; } // Turned, so the grid of the noise never shows.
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
	EMISSION = vec3(1.0, 0.28, 0.05) * vein * side * (0.03 + 0.025 * sin(TIME * 0.9 + p.x) + heat * 1.7 * vein * vein) * joint
		+ vec3(1.0, 0.7, 0.3) * inlay * 0.05;

	// The half of the ring that belongs to whoever has the turn is lit.
	float mine = smoothstep(-0.25, 0.25, (p.y + 0.16) * turn) * abs(turn);
	vec3 magic = turn > 0.0 ? near_magic : far_magic;
	EMISSION += magic * inlay * mine * (0.62 + 0.18 * sin(TIME * 1.7)) * smoothstep(7.4, 1.5, abs(p.x));
	EMISSION += magic * mine * 0.05 * smoothstep(0.6, 0.0, abs(d - 1.63));
	float gap = (1.0 - joint) * 1.1 + vein * 0.5 + inlay * 1.6 + 0.035;
	for (int i = 0; i < 4; i++) {
		if (waves[i].w <= 0.001) continue;
		float behind = waves[i].z - length(p - waves[i].xy);
		float front = smoothstep(-0.12, 0.0, behind) * exp(-max(behind, 0.0) * 1.5);
		EMISSION += wave_colors[i].rgb * front * waves[i].w * gap;
	}
}
