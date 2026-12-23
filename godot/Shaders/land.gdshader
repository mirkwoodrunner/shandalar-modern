shader_type spatial;
// The ground. Two textures say what kind of land each tile is. Noise bends the borders between them.
uniform sampler2D first : filter_linear, repeat_disable;  // plains, forest, swamp, mountain
uniform sampler2D second : filter_linear, repeat_disable; // island, water
uniform vec2 size;
varying vec3 world;
varying vec3 slope;

// Soft noise from a texture, much cheaper than working it out here. Repeats every 16 units.
uniform sampler2D clouds : filter_linear_mipmap, repeat_enable;
float fbm(vec2 p) { return 0.47 + (texture(clouds, p / 16.0).r - 0.5) * 0.62; }
float noise(vec2 p) { return texture(clouds, p / 32.0).g; }

void vertex() {
	world = VERTEX;
	slope = NORMAL;
}

void fragment() {
	vec2 p = world.xz;
	vec2 bent = p + (vec2(fbm(p * 1.3), fbm(p * 1.3 + 31.0)) - 0.47) * 1.1;
	vec4 a = pow(texture(first, bent / size), vec4(2.0));
	float island = pow(texture(second, bent / size).r, 2.0);
	float all = max(dot(a, vec4(1.0)) + island, 0.0001);
	a /= all;
	island /= all;

	float big = fbm(p * 0.7), mid = fbm(p * 3.1), fine = fbm(p * 11.0);
	float blades = noise(p * vec2(38.0, 17.0));
	vec3 plains = mix(vec3(0.34, 0.40, 0.11), vec3(0.62, 0.54, 0.20), smoothstep(0.3, 0.62, big)) * (0.72 + mid * 0.45 + blades * 0.14);
	vec3 forest = mix(vec3(0.07, 0.15, 0.05), vec3(0.17, 0.25, 0.08), mid) * (0.8 + fine * 0.5);
	float pool = smoothstep(0.47, 0.40, fbm(p * 1.9 + 5.0));
	vec3 swamp = mix(mix(vec3(0.17, 0.15, 0.09), vec3(0.25, 0.27, 0.12), mid) * (0.7 + fine * 0.6), vec3(0.035, 0.06, 0.055), pool);
	float steep = 1.0 - normalize(slope).y;
	vec3 rock = mix(vec3(0.31, 0.26, 0.22), vec3(0.47, 0.42, 0.37), mid) * (0.65 + fine * 0.6);
	rock = mix(rock, vec3(0.26, 0.29, 0.13), smoothstep(0.34, 0.2, world.y + (mid - 0.5) * 0.2) * 0.8);
	float snow = smoothstep(0.86, 1.0, world.y + (mid - 0.5) * 0.35) * smoothstep(0.42, 0.24, steep);
	rock = mix(rock, vec3(0.74, 0.78, 0.86), snow);
	vec3 isle = mix(vec3(0.20, 0.40, 0.20), vec3(0.36, 0.52, 0.24), mid) * (0.75 + fine * 0.5);
	isle = mix(isle, vec3(0.74, 0.65, 0.43), smoothstep(0.50, 0.62, fbm(p * 1.2 + 60.0)));

	vec3 ground = plains * a.x + forest * a.y + swamp * a.z + rock * a.w + isle * island;
	float sand = smoothstep(0.06, 0.02, world.y + (fine - 0.5) * 0.05);
	ground = mix(ground, vec3(0.72, 0.62, 0.42) * (0.8 + fine * 0.4), sand);
	ground *= mix(1.0, 0.45, smoothstep(0.012, -0.02, world.y));
	ALBEDO = pow(ground, vec3(1.65)) * 0.92;
	ROUGHNESS = mix(0.95, 0.18, pool * a.z);
	SPECULAR = 0.25;
	vec2 grain = vec2(noise(p * 14.0 + 0.7) - noise(p * 14.0 - 0.7), noise(p * 14.0 + 9.0) - noise(p * 14.0 + 7.6));
	NORMAL = normalize(NORMAL + (VIEW_MATRIX * vec4(grain.x, 0.0, grain.y, 0.0)).xyz * 0.16 * (1.0 - pool * a.z));
}
