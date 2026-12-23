shader_type spatial;
// Trees, bushes and grass, swaying a little.
void vertex() {
	vec3 base = MODEL_MATRIX[3].xyz;
	float gust = sin(TIME * 1.4 + base.x * 0.9 + base.z * 0.6) * 0.6 + sin(TIME * 3.1 + base.x * 2.3) * 0.25;
	VERTEX.xz += vec2(gust, gust * 0.4) * 0.05 * VERTEX.y * VERTEX.y * 4.0;
	COLOR.rgb = pow(COLOR.rgb, vec3(2.2));
}
void fragment() {
	ALBEDO = COLOR.rgb;
	ROUGHNESS = 0.95;
	SPECULAR = 0.12;
	BACKLIGHT = COLOR.rgb * 0.25;
}
