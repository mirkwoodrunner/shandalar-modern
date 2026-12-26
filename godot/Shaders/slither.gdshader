shader_type spatial;
// The painted material for the coils of the Ancient Wurm. While it travels, a wave runs through them from the neck to
// the tail. All rings move together at the same angle, so they never pass through each other.

instance uniform float slide = 0.0;  // How far the wave has come, in radians.
instance uniform float pace = 0.0;   // 0 at rest, 1 on the way.

const vec2 CENTRE = vec2(0.0, 0.3);  // Of the coils, in the model.
const float WAVES = 3.0;             // A whole number, or the coils would tear where the angle starts over.

void vertex() {
	vec2 out_ = VERTEX.xz - CENTRE;
	float wave = atan(out_.y, out_.x) * WAVES + slide;
	// The part that rises into the neck stays where the neck is.
	float loose = pace * (1.0 - smoothstep(0.35, 0.75, VERTEX.y));
	VERTEX.xz += normalize(out_ + vec2(0.0001)) * sin(wave) * 0.11 * loose;
	VERTEX.y += max(0.0, cos(wave)) * 0.09 * loose;
}

void fragment() {
	ALBEDO = mix(pow((COLOR.rgb + 0.055) / 1.055, vec3(2.4)), COLOR.rgb / 12.92, lessThan(COLOR.rgb, vec3(0.04045)));
	ROUGHNESS = 0.75;
}
