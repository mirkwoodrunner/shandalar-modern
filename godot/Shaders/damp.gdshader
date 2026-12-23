shader_type spatial;
// Old stone that never dries. Puddles, moss and streaks follow the place in the world, so they run on
// from one block to the next.
uniform sampler2D clouds : filter_linear_mipmap, repeat_enable;
uniform vec2 shift; // Other puddles in every dungeon.
varying vec3 world;
varying vec3 up;

float fbm(vec2 p) { return 0.47 + (texture(clouds, p / 16.0).r - 0.5) * 0.62; }

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	up = normalize(mat3(MODEL_MATRIX) * NORMAL);
}

void fragment() {
	float flat_ = smoothstep(0.6, 0.9, up.y);
	float side = 1.0 - flat_;
	// Along a wall, and down it.
	vec2 face = abs(up.x) > abs(up.z) ? world.zy : world.xy;
	vec2 p = mix(face, world.xz, flat_) + shift;
	float big = fbm(p * 0.9), fine = fbm(p * 7.0);

	vec3 stone = pow(COLOR.rgb, vec3(2.2)) * (0.36 + fine * 0.72);
	float floor_ = flat_ * step(world.y, 0.1);
	float pool = floor_ * smoothstep(0.50, 0.55, big + (fine - 0.47) * 0.08);
	float damp = max(floor_ * smoothstep(0.42, 0.53, big), side * smoothstep(0.44, 0.60, fbm(vec2(p.x * 5.0, p.y * 0.5))));
	float moss = smoothstep(0.50, 0.62, fbm(p * 1.7 + 40.0) + (fine - 0.47) * 0.5 + side * 0.10 * smoothstep(0.28, 0.0, world.y));
	moss *= 1.0 - pool;

	vec3 color = stone * mix(1.0, 0.5, damp);
	color = mix(color, vec3(0.022, 0.055, 0.026) * (0.55 + fine * 1.4), moss * 0.85);
	color = mix(color, vec3(0.012, 0.030, 0.034), pool * 0.88);
	ALBEDO = color;
	ROUGHNESS = mix(mix(mix(0.85, 0.36, damp), 0.95, moss), 0.13, pool);
	SPECULAR = mix(0.35, 0.45, pool);

	// Water lies level and trembles. Stone is rough. Only work out the one that shows.
	vec3 way = up;
	if (pool > 0.5) {
		vec2 q = p * 5.0 + vec2(TIME * 0.12, -TIME * 0.09);
		way = vec3((fbm(q) - 0.47) * 0.14, 1.0, (fbm(q + 9.1) - 0.47) * 0.14);
		// The dark above, seen in the water, in slow ripples.
		EMISSION = vec3(0.007, 0.018, 0.022) * pool * (0.35 + smoothstep(0.36, 0.62, fbm(p * 1.1 + TIME * 0.03)));
	} else {
		float grit = (fbm(p * 13.0) - 0.47) * 0.35;
		way += vec3(grit, (fine - 0.47) * side * 0.3, (fine - 0.47) * 0.3);
	}
	NORMAL = normalize((VIEW_MATRIX * vec4(way, 0.0)).xyz);
}
