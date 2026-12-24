shader_type canvas_item;
// Letters of old gold. Now and then a light runs over them.
uniform float tall = 150.0;
varying vec2 at;

void vertex() { at = VERTEX; }

void fragment() {
	float down = clamp(at.y / tall, 0.0, 1.0);
	vec3 gold = mix(vec3(1.0, 0.93, 0.68), vec3(0.89, 0.63, 0.24), smoothstep(0.28, 0.55, down));
	gold = mix(gold, vec3(0.50, 0.27, 0.09), smoothstep(0.55, 0.86, down));
	gold += vec3(0.35, 0.28, 0.14) * smoothstep(0.03, 0.0, abs(down - 0.55));
	float run = fract(TIME * 0.09) * 2600.0 - 300.0;
	gold += vec3(0.7, 0.6, 0.4) * smoothstep(70.0, 0.0, abs(at.x + at.y * 0.5 - run));
	// The outline is black, and stays so.
	COLOR.rgb *= gold;
}
