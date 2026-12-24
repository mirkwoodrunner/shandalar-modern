shader_type spatial;
// A tongue of fire. Each particle is one, licking upwards as it burns out.
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;
uniform vec4 tint : source_color = vec4(1.0, 0.42, 0.1, 1.0);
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
	mat4 view = mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = VIEW_MATRIX * view * mat4(
		vec4(length(MODEL_MATRIX[0].xyz), 0, 0, 0), vec4(0, length(MODEL_MATRIX[1].xyz), 0, 0),
		vec4(0, 0, length(MODEL_MATRIX[2].xyz), 0), vec4(0, 0, 0, 1));
}

void fragment() {
	vec2 p = vec2(UV.x * 2.0 - 1.0, 1.0 - UV.y);
	float lick = noise(vec2(p.x * 2.2 + seed * 50.0, p.y * 2.6 - age * 5.0 - TIME * 1.5));
	p.x += (lick - 0.5) * 0.9 * p.y;
	float wide = 0.62 * sqrt(p.y + 0.02) * (1.0 - p.y);
	float body = smoothstep(0.0, 0.34, wide * 1.5 - abs(p.x) - lick * 0.12) * smoothstep(0.0, 0.08, p.y);
	body *= smoothstep(1.0, 0.45, age + (1.0 - lick) * 0.25);
	vec3 hot = mix(tint.rgb, vec3(1.0, 0.86, 0.45), pow(body, 2.0) * (1.0 - p.y));
	ALBEDO = hot * body * COLOR.a * 1.7;
	ALPHA = body * COLOR.a * tint.a;
}
