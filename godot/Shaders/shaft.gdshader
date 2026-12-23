shader_type spatial;
// Daylight falling down a staircase. Fades toward its edges and its top.
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;

uniform vec4 color : source_color = vec4(1.0);
uniform float height = 2.6;
varying float up;

void vertex() {
	up = clamp(VERTEX.y / height + 0.5, 0.0, 1.0);
}

void fragment() {
	float facing = abs(dot(normalize(NORMAL), normalize(VIEW)));
	float drift = 0.9 + 0.1 * sin(TIME * 0.9 + up * 5.0);
	ALBEDO = color.rgb;
	ALPHA = 0.5 * pow(facing, 1.3) * pow(max(1.0 - up, 0.0), 1.4) * drift;
}
