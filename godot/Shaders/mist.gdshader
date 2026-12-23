shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never;
// Mist over everything unseen. The sheet floats above the land, so it looks up the ground behind it.
uniform sampler2D known : filter_linear, repeat_disable;
uniform vec2 size;
varying vec3 world;

// Soft noise from a texture, much cheaper than working it out here. Repeats every 16 units.
uniform sampler2D clouds : filter_linear_mipmap, repeat_enable;
float fbm(vec2 p) { return 0.47 + (texture(clouds, p / 16.0).r - 0.5) * 0.62; }
float noise(vec2 p) { return texture(clouds, p / 32.0).g; }

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec3 ray = world - CAMERA_POSITION_WORLD;
	vec2 ground = world.xz + ray.xz * (world.y - 0.15) / max(-ray.y, 0.01);
	vec2 inside = step(vec2(0.0), ground) * step(ground, size);
	float seen = texture(known, ground / size).r * inside.x * inside.y;
	vec2 drift = vec2(TIME * 0.05, TIME * 0.022);
	float cloud = fbm(ground * 0.75 + drift);
	float wisps = fbm(ground * 2.2 - drift * 1.7 + cloud * 2.0);
	vec3 color = mix(vec3(0.012, 0.012, 0.024), vec3(0.085, 0.08, 0.125), smoothstep(0.25, 0.75, cloud * 0.55 + wisps * 0.5));
	ALBEDO = color;
	ALPHA = 1.0 - smoothstep(0.22, 0.62, seen + (wisps - 0.5) * 0.7 * step(0.001, seen));
}
