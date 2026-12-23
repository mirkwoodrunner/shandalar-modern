shader_type spatial;
render_mode cull_disabled;
// The sea, pale over shallows and with foam along the shore.
uniform sampler2D bed : filter_linear, repeat_disable; // Height of the ground.
uniform vec2 size;
varying vec3 world;

// Soft noise from a texture, much cheaper than working it out here. Repeats every 16 units.
uniform sampler2D clouds : filter_linear_mipmap, repeat_enable;
float fbm(vec2 p) { return 0.47 + (texture(clouds, p / 16.0).r - 0.5) * 0.62; }
float noise(vec2 p) { return texture(clouds, p / 32.0).g; }

float waves(vec2 p) {
	return noise(p * 2.1 + vec2(TIME * 0.35, TIME * 0.2)) * 0.6 + noise(p * 4.7 - vec2(TIME * 0.4, TIME * 0.5)) * 0.4;
}

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 p = world.xz;
	vec2 inside = step(vec2(0.0), p) * step(p, size);
	float depth = mix(0.75, -texture(bed, p / size).r, inside.x * inside.y);
	float swell = waves(p);
	float shallow = exp(-max(depth, 0.0) * 5.5);
	float lap = sin(depth * 34.0 + TIME * 1.3 + noise(p * 2.5) * 4.0) * 0.5 + 0.5;
	float foam = smoothstep(0.17, 0.0, depth) * smoothstep(0.35, 0.8, lap * 0.7 + noise(p * 9.0 + TIME * 0.2) * 0.6);
	vec3 water = mix(vec3(0.012, 0.075, 0.16), vec3(0.06, 0.36, 0.40), shallow) * (0.8 + swell * 0.4);
	ALBEDO = mix(water, vec3(0.86, 0.93, 0.94), foam * 0.85);
	ALPHA = clamp(mix(0.45, 1.0, smoothstep(0.0, 0.3, depth)) + foam, 0.0, 1.0);
	ROUGHNESS = mix(0.13, 0.7, foam);
	SPECULAR = 0.6;
	float e = 0.12;
	vec3 tilt = vec3(waves(p - vec2(e, 0.0)) - waves(p + vec2(e, 0.0)), 0.0, waves(p - vec2(0.0, e)) - waves(p + vec2(0.0, e)));
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(vec3(0.0, 1.0, 0.0) + tilt * 0.5), 0.0)).xyz);
}
