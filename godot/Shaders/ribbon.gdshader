shader_type canvas_item;
// A dark band behind a banner, with a line of light above and below it that opens from the middle.
uniform vec4 tint : source_color = vec4(1.0);
uniform float open = 0.0;

void fragment() {
	float x = abs(UV.x * 2.0 - 1.0), y = abs(UV.y * 2.0 - 1.0);
	float reach = open * 0.8;
	float along = smoothstep(reach, reach * 0.25, x);
	float line = smoothstep(0.035, 0.0, abs(y - 0.72)) + 0.35 * smoothstep(0.16, 0.0, abs(y - 0.72));
	float gem = smoothstep(0.07, 0.03, x * 9.0 + abs(y - 0.72) * 0.9) * 1.6;
	float band = smoothstep(0.98, 0.5, y) * along * 0.62;
	float light = (line * along + gem * along) * step(0.001, open);
	COLOR = vec4(tint.rgb * light, clamp(band + light, 0.0, 1.0) * step(0.001, open));
}
