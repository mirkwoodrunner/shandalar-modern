shader_type spatial;
// Particles with a shape: leaves, smoke, splinters and feathers. Unlike spark.gdshader they cover what is behind them.
render_mode unshaded, blend_mix, depth_draw_never, shadows_disabled, cull_disabled;
uniform int shape = 0; // 0 leaf, 1 smoke, 2 splinter, 3 feather
uniform vec4 tint : source_color = vec4(1.0);
varying float seed;
varying float age;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void vertex() {
	seed = fract(float(INSTANCE_ID) * 0.618034);
	age = INSTANCE_CUSTOM.y;
	// Faces the camera, but turns, and tumbles unless it is smoke.
	float turn = seed * 6.2831 + age * (shape == 1 ? 0.8 : 5.0) * (seed > 0.5 ? 1.0 : -1.0);
	vec2 at = VERTEX.xy;
	if (shape != 1) at.x *= 0.25 + 0.75 * abs(cos(age * 9.0 + seed * 20.0));
	VERTEX.xy = mat2(vec2(cos(turn), sin(turn)), vec2(-sin(turn), cos(turn))) * at;
	mat4 view = mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = VIEW_MATRIX * view * mat4(
		vec4(length(MODEL_MATRIX[0].xyz), 0, 0, 0), vec4(0, length(MODEL_MATRIX[1].xyz), 0, 0),
		vec4(0, 0, length(MODEL_MATRIX[2].xyz), 0), vec4(0, 0, 0, 1));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	vec4 light = COLOR * tint;
	float body;
	vec3 color = light.rgb;
	if (shape == 0) {
		float wide = 0.42 * (1.0 - p.y * p.y) * (1.0 - 0.35 * p.y);
		body = smoothstep(0.05, -0.03, abs(p.x) - wide);
		float vein = smoothstep(0.05, 0.0, abs(p.x)) + 0.5 * smoothstep(0.12, 0.0, abs(fract(p.y * 3.0 + abs(p.x) * 2.0) - 0.5));
		color *= (0.7 + seed * 0.7) * (1.0 + (p.x > 0.0 ? 0.25 : 0.0) + vein * 0.35);
	} else if (shape == 1) {
		float puff = noise(p * 1.7 + seed * 40.0 + age) * 0.65 + noise(p * 4.1 + seed * 90.0 - age) * 0.35;
		body = smoothstep(1.0, 0.1, length(p) + (puff - 0.5) * 0.9) * smoothstep(0.0, 0.12, age);
		color *= 0.6 + puff * 0.8;
	} else if (shape == 2) {
		float wide = 0.34 * (1.0 - abs(p.y + 0.2 * sign(p.x)));
		body = smoothstep(0.03, -0.02, abs(p.x) - wide);
		color *= p.x > (seed - 0.5) * 0.3 ? 1.5 : 0.75;
	} else {
		float bend = p.x + 0.18 * p.y * p.y;
		float wide = 0.26 * sqrt(max(1.0 - p.y * p.y, 0.0)) * (0.85 + 0.15 * sin(p.y * 22.0));
		body = smoothstep(0.06, -0.04, abs(bend) - wide);
		color *= 0.85 + 0.3 * smoothstep(0.06, 0.0, abs(bend));
	}
	ALBEDO = color;
	ALPHA = clamp(body * light.a, 0.0, 1.0);
}
