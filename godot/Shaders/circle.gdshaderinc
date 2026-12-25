// What every ground that a duel is fought on has in common: the ring of inlaid metal at its centre, the line
// between the players, and the magic that runs through both.
uniform float heat = 0.0;
// Light that runs outwards through the gaps in the ground: where from (x, z), how far it is, how strong.
uniform vec4 waves[4];
uniform vec4 wave_colors[4] : source_color;
uniform float turn = 0.0; // Whose turn it is: 1 for the player, -1 for the opponent.
uniform vec3 near_magic : source_color = vec3(1.0, 0.45, 0.18);
uniform vec3 far_magic : source_color = vec3(0.6, 0.72, 1.0);

float ring(float d, float r, float w) { return smoothstep(w, 0.0, abs(d - r)); }
float from_middle(vec2 p) { return length(p * vec2(1.0, 1.25) - vec2(0.0, -0.2)); }

/** How much of the ground here is metal. worn is a noise from 0 to 1. */
float inlay_at(vec2 p, float worn) {
	float d = from_middle(p);
	float inlay = ring(d, 1.55, 0.022) + ring(d, 1.72, 0.010);
	inlay += smoothstep(0.020, 0.0, abs(p.y + 0.16)) * step(1.72, d) * smoothstep(7.4, 5.5, abs(p.x));
	return clamp(inlay, 0.0, 1.0) * (0.55 + 0.45 * worn);
}

/** The light of the ring, and of the waves where the ground has gaps. */
vec3 magic_at(vec2 p, float inlay, float gap) {
	// The half of the ring that belongs to whoever has the turn is lit.
	float mine = smoothstep(-0.25, 0.25, (p.y + 0.16) * turn) * abs(turn);
	vec3 magic = turn > 0.0 ? near_magic : far_magic;
	vec3 light = vec3(1.0, 0.7, 0.3) * inlay * 0.05;
	light += magic * inlay * mine * (0.62 + 0.18 * sin(TIME * 1.7)) * smoothstep(7.4, 1.5, abs(p.x));
	light += magic * mine * 0.05 * smoothstep(0.6, 0.0, abs(from_middle(p) - 1.63));
	for (int i = 0; i < 4; i++) {
		if (waves[i].w <= 0.001) continue;
		float behind = waves[i].z - length(p - waves[i].xy);
		float front = smoothstep(-0.12, 0.0, behind) * exp(-max(behind, 0.0) * 1.5);
		light += wave_colors[i].rgb * front * waves[i].w * (gap + inlay * 1.6 + 0.035);
	}
	return light;
}
