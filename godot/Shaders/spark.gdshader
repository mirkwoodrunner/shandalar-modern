shader_type spatial;
// Soft round light for every particle and flash. Colour comes from the vertex colour.
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;
uniform float ring = 0.0;
uniform bool billboard = true;
uniform vec4 tint : source_color = vec4(1.0);

void vertex() {
	if (billboard) {
		mat4 view = mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
		MODELVIEW_MATRIX = VIEW_MATRIX * view * mat4(
			vec4(length(MODEL_MATRIX[0].xyz), 0, 0, 0), vec4(0, length(MODEL_MATRIX[1].xyz), 0, 0),
			vec4(0, 0, length(MODEL_MATRIX[2].xyz), 0), vec4(0, 0, 0, 1));
	}
}

void fragment() {
	float d = length(UV - 0.5) * 2.0;
	float dot_shape = pow(max(1.0 - d, 0.0), 2.2);
	float ring_shape = smoothstep(0.35, 0.0, abs(d - 0.72)) * step(d, 1.0);
	float a = mix(dot_shape, ring_shape, ring);
	vec4 light = COLOR * tint;
	ALBEDO = light.rgb * a * light.a * 1.6;
	ALPHA = clamp(a * light.a, 0.0, 1.0);
}
