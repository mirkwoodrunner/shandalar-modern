shader_type canvas_item;
uniform float dark = 0.72;
// Darkens the left side of the picture, so that the words on it can be read.
void fragment() {
	float left = smoothstep(dark, 0.0, UV.x) * dark;
	float edge = smoothstep(0.55, 1.0, length((UV - 0.5) * vec2(1.25, 1.15))) * 0.45;
	COLOR = vec4(0.02, 0.012, 0.03, max(left, edge));
}
