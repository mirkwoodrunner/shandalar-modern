shader_type spatial;
// A circle of magic drawn in light on the table. It is written around once, turns slowly, and goes out.
render_mode unshaded, blend_add, depth_draw_never, shadows_disabled, cull_disabled;
uniform vec4 tint : source_color = vec4(1.0);
uniform float drawn = 1.0; // How much of it has been written, from 0 to 1.
uniform float sides = 5.0;

float hash(float n) { return fract(sin(n * 91.17) * 43758.5453); }
float line(float d, float w) { return smoothstep(w, w * 0.25, abs(d)) + 0.35 * smoothstep(w * 5.0, 0.0, abs(d)); }
// Distance to the edge of a regular shape with its corners at r.
float shape(vec2 p, float n, float r, float turn) {
	float part = 6.28318 / n;
	float a = mod(atan(p.y, p.x) + turn, part) - part * 0.5;
	return length(p) * cos(a) - r * cos(part * 0.5);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p), a = atan(p.y, p.x), t = TIME * 0.35;
	float light = line(r - 0.95, 0.012) + line(r - 0.76, 0.008) + line(r - 0.30, 0.008);
	light += line(shape(p, sides, 0.76, t), 0.009) + line(shape(p, sides, 0.76, t + 3.14159 / sides), 0.009);
	light += line(shape(p, sides, 0.30, -t * 1.7), 0.007);
	// Signs in the band, each made of a few strokes that differ from the next.
	float around = (a + 3.14159) / 6.28318 * 24.0 + t * 1.2;
	float which = mod(floor(around), 24.0);
	vec2 q = vec2((fract(around) - 0.5) * 0.19, r - 0.855);
	float inside = step(abs(q.x), 0.052) * step(abs(q.y), 0.062);
	float strokes = 0.0;
	for (float i = 0.0; i < 3.0; i++) {
		float tilt = floor(hash(which * 3.0 + i) * 4.0) * 0.7854;
		vec2 off = (vec2(hash(which + i * 7.0), hash(which + i * 13.0)) - 0.5) * 0.06;
		strokes += smoothstep(0.011, 0.004, abs(dot(q - off, vec2(cos(tilt), sin(tilt)))));
	}
	light += min(strokes, 1.0) * inside * 0.8;
	// Written around from one point, with both ends of the line fading out.
	float turned = fract(a / 6.28318 + 0.75);
	light *= smoothstep(0.0, 0.18, drawn * 1.18 - turned) * mix(smoothstep(0.0, 0.12, turned), 1.0, smoothstep(0.0, 0.18, drawn * 1.18 - 1.0));
	light += 0.10 * smoothstep(1.0, 0.2, r) * drawn;
	light *= step(r, 0.995);
	ALBEDO = tint.rgb * light * tint.a * 1.5;
	ALPHA = clamp(light * tint.a, 0.0, 1.0);
}
