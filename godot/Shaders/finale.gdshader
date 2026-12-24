shader_type canvas_item;
// The end of a duel. Rays of gold turn behind the word for a win. A loss goes cold and dark from the edges.
uniform float won = 1.0;
uniform float amount = 0.0;


void fragment() {
	vec2 p = (UV - vec2(0.5, 0.45)) * vec2(1.6, 1.0);
	float r = length(p), a = atan(p.y, p.x);
	float shine = 0.0;
	for (float i = 1.0; i < 3.0; i++) {
		float n = a / 6.28318 * 9.0 * i, turn = TIME * 0.22 * (i > 1.5 ? -1.0 : 1.0);
		shine += pow(0.5 + 0.5 * sin(n * 6.28318 + turn * 6.28318), 4.0) * 0.5;
	}
	shine *= smoothstep(0.95 * amount, 0.05, r) * smoothstep(0.02, 0.2, r);
	vec4 win = vec4(vec3(1.0, 0.76, 0.32), (shine * 0.55 + smoothstep(0.7, 0.0, r) * 0.22) * amount);
	vec4 loss = vec4(vec3(0.02, 0.03, 0.06), smoothstep(0.05, 0.85, r) * 0.88 * amount + 0.22 * amount);
	COLOR = mix(loss, win, won);
}
