shader_type spatial;
// Cold vapor over a dungeon floor. It is lit like everything else, so it fades into the dark,
// but only at the corners of each tile, which is cheap and soft enough.
render_mode blend_mix, depth_draw_never, shadows_disabled, specular_disabled, vertex_lighting;
uniform sampler2D clouds : filter_linear_mipmap, repeat_enable;
varying vec3 world;

float fbm(vec2 p) { return 0.47 + (texture(clouds, p / 16.0).r - 0.5) * 0.62; }

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 p = world.xz + world.y * 20.0;
	vec2 drift = vec2(TIME * 0.07, TIME * 0.03);
	float wisps = fbm(p * 0.55 + drift) * 0.6 + fbm(p * 1.3 - drift * 1.4) * 0.4;
	ALBEDO = vec3(0.34, 0.46, 0.50);
	ALPHA = 0.13 * smoothstep(0.38, 0.68, wisps);
}
