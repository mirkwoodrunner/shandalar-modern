shader_type canvas_item;
// The old card frame, painted: black border, mottled colour, a bevelled art window and a text box.
// Drawn from scratch in the style of the 1993 to 2003 cards. No scan is used.

uniform vec2 card = vec2(512.0, 716.0);
uniform float border = 24.0;
uniform vec4 window = vec4(58.0, 74.0, 396.0, 318.0); // x, y, width, height
uniform vec4 box = vec4(58.0, 442.0, 396.0, 184.0);   // no text box when the width is 0
uniform vec3 base : source_color = vec3(0.6, 0.25, 0.17);
uniform vec3 fleck : source_color = vec3(0.75, 0.4, 0.25);
uniform vec3 paper : source_color = vec3(0.85, 0.7, 0.6);
uniform vec4 trim : source_color = vec4(0.0); // the thin coloured line on lands
uniform float cloudy = 1.0; // 1 is marbled like stone, 0 is an even grain
uniform float emboss = 0.0; // raised leaves in the text box, as on white cards

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
	float sum = 0.0, a = 0.5;
	for (int i = 0; i < 5; i++) { sum += noise(p) * a; p = p * 2.03 + 17.0; a *= 0.5; }
	return sum;
}
// Distance to the edge of a rectangle, negative inside.
float edge(vec2 p, vec4 r) {
	vec2 q = abs(p - r.xy - r.zw * 0.5) - r.zw * 0.5;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
// Above 0 on the sides that face the light at the top left, below 0 on the others.
float facing(vec2 p, vec4 r) {
	vec2 n = (p - r.xy - r.zw * 0.5) / r.zw;
	vec2 q = abs(p - r.xy - r.zw * 0.5) - r.zw * 0.5;
	return q.x > q.y ? -sign(n.x) : -sign(n.y);
}

void fragment() {
	vec2 p = UV * card;
	vec4 frame = vec4(vec2(border), card - border * 2.0);
	float mottle = cloud(p * 0.021 + base.rg * 40.0);
	float speck = cloud(p * 0.11 + 9.0);
	vec3 color = mix(base, fleck, mix(speck, smoothstep(0.22, 0.78, mottle * 0.8 + speck * 0.2), cloudy));
	color *= 0.92 + 0.16 * hash(floor(p * 0.9));

	// The raised edges of the frame.
	float outer = edge(p, frame);
	float rim = smoothstep(-7.0, -2.0, outer);
	color *= 1.0 + rim * 0.42 * facing(p, frame);
	float art = edge(p, window);
	color *= 1.0 - smoothstep(9.0, 4.0, art) * 0.40 * facing(p, window);
	color = mix(color, trim.rgb, trim.a * smoothstep(1.6, 0.6, abs(art - 10.5)));
	color = mix(color, base * 0.16, smoothstep(4.0, 2.5, art));

	if (box.z > 0.0) {
		float text = edge(p, box);
		color *= 1.0 - smoothstep(8.0, 3.0, text) * 0.34 * facing(p, box);
		float fibre = cloud(p * vec2(0.03, 0.05) + 31.0) * 0.6 + cloud(p * 0.16) * 0.4;
		vec3 sheet = paper * (0.88 + 0.20 * fibre);
		float leaf = noise(p * vec2(0.09, 0.05)) + noise(p * vec2(0.05, 0.11) + 40.0);
		float leaf_lit = noise((p - 2.5) * vec2(0.09, 0.05)) + noise((p - 2.5) * vec2(0.05, 0.11) + 40.0);
		sheet *= 1.0 + emboss * clamp((sin(leaf * 16.0) - sin(leaf_lit * 16.0)) * 0.09, -0.12, 0.08);
		sheet *= 1.0 + smoothstep(-9.0, -6.0, text) * 0.16 * facing(p, box);
		color = mix(color, sheet, smoothstep(1.0, -1.0, text));
		color = mix(color, base * 0.25, smoothstep(2.2, 0.6, abs(text)) * 0.75);
		color = mix(color, trim.rgb, trim.a * smoothstep(2.0, 0.8, abs(text - 3.0)));
	}
	COLOR = vec4(mix(color, vec3(0.035, 0.03, 0.032) + speck * 0.02, smoothstep(-1.2, 0.4, outer)), 1.0);
}
