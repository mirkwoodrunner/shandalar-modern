shader_type spatial;
// The ground of a town: paving in the middle, and the land around it up to the horizon.
uniform sampler2D clouds : filter_linear_mipmap, repeat_enable;
uniform int land; // 0 plains, 1 forest, 2 swamp, 3 mountain, 4 island
uniform vec3 far : source_color; // What the distance fades into.
varying vec3 world;

float fbm(vec2 p) { return 0.47 + (texture(clouds, p / 16.0).r - 0.5) * 0.62; }
float noise(vec2 p) { return texture(clouds, p / 32.0).g; }
float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Irregular stones: how far the nearest joint is, and a number for the stone.
vec2 cobbles(vec2 p) {
	vec2 cell = floor(p), part = fract(p);
	float first = 9.0, second = 9.0, own = 0.0;
	for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
		vec2 at = vec2(float(x), float(y));
		vec2 spot = at + 0.5 + (vec2(chance(cell + at), chance(cell + at + 7.3)) - 0.5) * 0.62;
		float d = length(spot - part);
		if (d < first) { second = first; first = d; own = chance(cell + at + 3.1); } else second = min(second, d);
	}
	return vec2(second - first, own);
}

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 p = world.xz;
	float big = fbm(p * 0.35), mid = fbm(p * 1.3), fine = fbm(p * 6.0), blades = noise(p * vec2(19.0, 9.0));
	vec3 way = vec3((noise(p * 9.0) - 0.5) * 0.5, 1.0, (noise(p * 9.0 + 5.0) - 0.5) * 0.5);
	float rough = 0.95;
	vec3 ground;
	float wet = 0.0;
	// The paving ends in a ragged edge. A road leads to the front.
	float road = max(abs(p.x + sin(p.y * 0.5) * 0.4) * 2.6, 3.0 - p.y);
	float rim = min(length((p - vec2(0.0, -1.3)) * vec2(0.78, 1.0)), road) + (mid - 0.47) * 2.2;
	float paved = smoothstep(4.75, 4.35, rim);
	if (land == 0) ground = mix(vec3(0.33, 0.42, 0.12), vec3(0.60, 0.55, 0.21), smoothstep(0.34, 0.62, big)) * (0.70 + mid * 0.4 + blades * 0.22);
	else if (land == 1) ground = mix(vec3(0.10, 0.19, 0.06), vec3(0.27, 0.30, 0.11), mid) * (0.75 + fine * 0.6);
	else if (land == 2) {
		float mud = smoothstep(0.50, 0.56, big + (mid - 0.47) * 0.5);
		wet = 1.0 - mud;
		ground = mix(vec3(0.07, 0.11, 0.09) + vec3(0.05, 0.08, 0.02) * smoothstep(0.52, 0.6, fbm(p * 1.9 + TIME * 0.02)), mix(vec3(0.20, 0.18, 0.10), vec3(0.28, 0.31, 0.13), mid) * (0.7 + fine * 0.6), mud);
	}
	else if (land == 3) {
		ground = mix(vec3(0.62, 0.68, 0.80), vec3(0.86, 0.89, 0.95), mid) * (0.86 + fine * 0.25);
		ground = mix(ground, vec3(0.38, 0.35, 0.32) * (0.6 + fine * 0.7), smoothstep(0.56, 0.64, big + (fine - 0.47) * 0.4));
	}
	else {
		// Grass, then the beach, then the sea all around.
		float shore = length((p - vec2(0.0, -1.0)) * vec2(0.80, 1.0)) + (big - 0.47) * 7.0;
		ground = mix(mix(vec3(0.24, 0.42, 0.18), vec3(0.42, 0.54, 0.24), mid) * (0.75 + fine * 0.5), vec3(0.80, 0.70, 0.48) * (0.8 + fine * 0.4), smoothstep(5.2, 6.2, shore + (mid - 0.47) * 2.0));
		wet = smoothstep(9.2, 9.35, shore + sin(TIME * 0.7 + p.x * 0.4) * 0.12);
		float deep = smoothstep(9.2, 13.0, shore);
		vec3 sea = mix(vec3(0.20, 0.66, 0.66), vec3(0.05, 0.30, 0.50), deep);
		sea = mix(sea, vec3(0.92, 0.97, 0.97), smoothstep(9.75, 9.25, shore + (fine - 0.47) * 0.9));
		ground = mix(ground * mix(1.0, 0.62, smoothstep(8.4, 9.2, shore)), sea, wet);
	}
	if (wet > 0.5) {
		vec2 q = p * 1.2;
		way = vec3((noise(q + TIME * 0.12) - noise(q + 3.7 - TIME * 0.1)) * 0.35, 1.0, (noise(q * 1.1 + 9.0 - TIME * 0.09) - 0.5) * 0.35);
		rough = land == 2 ? 0.22 : 0.14;
	}
	if (paved > 0.0) {
		vec3 paving;
		vec3 lean = vec3(0.0, 1.0, 0.0);
		if (land == 2) { // Boards
			float row = floor(p.y * 4.2);
			vec2 cell = vec2(floor(p.x * 0.55 + chance(vec2(row, 2.0)) * 3.0), row);
			float joint = min(fract(p.y * 4.2), 1.0 - fract(p.y * 4.2)) / 4.2;
			float end = fract(p.x * 0.55 + chance(vec2(row, 2.0)) * 3.0); end = min(end, 1.0 - end) / 0.55;
			paving = vec3(0.45, 0.37, 0.25) * (0.68 + chance(cell) * 0.42) * (0.82 + noise(vec2(p.x * 3.0, p.y * 44.0)) * 0.36);
			paving *= mix(0.22, 1.0, smoothstep(0.004, 0.022, min(joint, end)));
		} else {
			vec2 stone = cobbles(p * 2.7);
			vec3 a = land == 3 ? vec3(0.50, 0.50, 0.53) : land == 4 ? vec3(0.80, 0.74, 0.62) : land == 1 ? vec3(0.46, 0.44, 0.36) : vec3(0.62, 0.56, 0.46);
			paving = a * (0.70 + stone.y * 0.42) * (0.82 + fine * 0.36);
			float joint = smoothstep(0.03, 0.13, stone.x);
			vec3 between = land == 1 ? vec3(0.16, 0.24, 0.08) : land == 3 ? vec3(0.72, 0.77, 0.86) : a * 0.42;
			paving = mix(between, paving, joint);
			if (land == 3) paving = mix(paving, vec3(0.80, 0.84, 0.92), smoothstep(0.50, 0.60, mid + (fine - 0.47) * 0.5) * 0.85);
			lean.xz = (vec2(chance(vec2(stone.y, 1.0)), chance(vec2(stone.y, 2.0))) - 0.5) * 0.22;
		}
		ground = mix(ground, paving, paved);
		way = mix(way, lean, paved);
		rough = mix(rough, 0.85, paved);
	}
	ground = pow(ground, vec3(1.65)) * 0.92;
	float away = smoothstep(16.0, 42.0, length(p));
	ALBEDO = mix(ground, vec3(0.0), away);
	EMISSION = far * away;
	ROUGHNESS = mix(rough, 1.0, away);
	SPECULAR = 0.3 * (1.0 - away);
	NORMAL = normalize((VIEW_MATRIX * vec4(way, 0.0)).xyz);
}
