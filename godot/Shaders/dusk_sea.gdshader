shader_type spatial;
// The sea below the cliff. It mirrors the evening sky, with a path of light towards the sun.
render_mode unshaded, shadows_disabled;
#include "dusk.gdshaderinc"
varying vec3 world;

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

float height(vec2 p) {
	return noise(p * 0.35 + vec2(TIME * 0.12, TIME * 0.2)) * 0.6 + noise(p * vec2(0.8, 1.3) - vec2(TIME * 0.3, TIME * 0.1)) * 0.3 + noise(p * vec2(2.2, 3.1) + TIME * 0.45) * 0.12;
}

void fragment() {
	vec3 ray = world - CAMERA_POSITION_WORLD;
	float far = length(ray);
	ray /= far;
	float calm = 1.0 / (1.0 + far * 0.035);
	float h = height(world.xz);
	vec2 slope = vec2(height(world.xz + vec2(0.12, 0.0)) - h, height(world.xz + vec2(0.0, 0.12)) - h) / 0.12;
	vec3 up = normalize(vec3(-slope.x * calm, 1.6, -slope.y * calm));
	vec3 back = reflect(ray, up);
	back.y = abs(back.y);
	float shine = pow(1.0 - max(dot(-ray, up), 0.0), 3.0);
	vec3 deep = vec3(0.010, 0.022, 0.045);
	vec3 color = mix(deep, dusk(back), 0.10 + 0.75 * shine);
	float glint = pow(max(dot(back, normalize(SUN)), 0.0), 240.0);
	ALBEDO = color + vec3(1.0, 0.55, 0.25) * glint * 1.6;
}
