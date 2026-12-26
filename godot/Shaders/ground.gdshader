shader_type spatial;
// The land a duel is fought on, seen from above. Dark and calm enough that the cards on it stay easy to read.
#include "res://Shaders/circle.gdshaderinc"
uniform int kind = 1; // 1 plains, 2 forest, 3 swamp, 4 mountain, 5 island, 6 castle, 7 dungeon, 8 inn.
uniform sampler2D clouds : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 livery : source_color = vec3(0.4, 0.1, 0.1); // The carpet of the castle.
varying vec3 world;

float rich(vec2 p) { return clamp(0.5 + (texture(clouds, p / 16.0).r - 0.5) * 1.25, 0.0, 1.0); }
float soft(vec2 p) { return texture(clouds, p / 16.0).g; }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }

/** Uneven cells: how far the edge is, a number for the cell, and how far its middle is. */
vec3 cells(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	float near = 8.0, next = 8.0, id = 0.0;
	for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
		vec2 g = vec2(float(x), float(y));
		vec2 h = hash2(i + g);
		float d = length(g + 0.15 + h * 0.7 - f);
		if (d < near) { next = near; near = d; id = h.x; } else next = min(next, d);
	}
	return vec3(next - near, id, near);
}

/** Leaves of grass, lying in every direction. */
float blades(vec2 p, float scale) {
	vec2 q = p * scale;
	float lean = soft(p * 1.7) * 3.0;
	mat2 way = mat2(vec2(cos(lean), sin(lean)), vec2(-sin(lean), cos(lean)));
	return rich(way * q * vec2(7.0, 1.3)) * 0.6 + rich(q * vec2(5.0, 1.6) + 5.0) * 0.4;
}

void vertex() { world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	vec2 p = world.xz;
	float broad = rich(p * 0.55 + 3.0), fine = rich(p * 5.0);
	vec3 color = vec3(0.1), glow = vec3(0.0);
	float height = 0.0, rough = 0.9, gap = 0.1;

	if (kind == 1) {
		// Plains: long grass, sun-dried in places, trodden down where the duel is fought.
		float blade = blades(p, 1.1);
		float dry = smoothstep(0.30, 0.86, broad + (blade - 0.5) * 0.35);
		float bare = smoothstep(0.62, 0.84, rich(p * 0.42 + 9.0) + (fine - 0.5) * 0.35);
		color = mix(vec3(0.036, 0.052, 0.016), vec3(0.120, 0.098, 0.034), dry) * (0.45 + blade * 1.15);
		color = mix(color, vec3(0.085, 0.060, 0.036) * (0.6 + fine * 0.8), bare * 0.8);
		vec3 flower = cells(p * 2.3 + 20.0);
		float bloom = smoothstep(0.075, 0.045, flower.z) * step(0.86, flower.y) * (1.0 - bare);
		color = mix(color, mix(vec3(0.55, 0.50, 0.38), vec3(0.50, 0.36, 0.05), step(0.93, flower.y)), bloom);
		height = blade * 0.09 * (1.0 - bare) + fine * 0.02;
		gap = smoothstep(0.5, 0.32, blade) * 0.7;
	} else if (kind == 2) {
		// Forest: moss and fallen leaves under trees whose shadows move.
		float moss = smoothstep(0.40, 0.60, broad + (fine - 0.5) * 0.3);
		vec3 leaf = cells(p * 6.5 + (fine - 0.5) * 1.6), under = cells(p * vec2(4.6, 5.4) + 40.0 - (fine - 0.5) * 1.2);
		vec3 litter = mix(vec3(0.046, 0.027, 0.013), vec3(0.080, 0.052, 0.020), under.y * 0.6 + fine * 0.4);
		// Single leaves lie on top, in the colors of autumn.
		float single = smoothstep(0.42, 0.30, leaf.z) * step(0.62, leaf.y);
		litter = mix(litter, mix(vec3(0.115, 0.066, 0.018), vec3(0.090, 0.026, 0.012), step(0.86, leaf.y)), single * 0.75);
		litter *= 0.62 + smoothstep(0.0, 0.3, under.x) * 0.3 + (rich(p * 11.0) - 0.5) * 0.7;
		vec3 green = mix(vec3(0.016, 0.036, 0.012), vec3(0.046, 0.076, 0.020), fine) * (0.65 + rich(p * 11.0) * 0.7);
		color = mix(litter, green, moss);
		float vein = abs(rich(p * vec2(0.30, 0.42) + 1.7) - 0.5);
		float root = smoothstep(0.030, 0.008, vein + (fine - 0.5) * 0.012);
		color = mix(color, vec3(0.052, 0.033, 0.020) * (0.6 + fine), root);
		float shade = soft(p * 0.75 + vec2(TIME * 0.05, sin(TIME * 0.4) * 0.12)) * 0.6 + soft(p * 1.7 - TIME * 0.03) * 0.4;
		color *= 0.62 + smoothstep(0.44, 0.60, shade) * 0.95;
		height = (1.0 - moss) * (single * 0.016 + under.y * 0.02) + moss * fine * 0.05 + root * 0.07;
		gap = (1.0 - moss) * smoothstep(0.16, 0.0, under.x) * 0.8 + root * 0.4;
	} else if (kind == 3) {
		// Swamp: mud, and black water standing in it.
		float level = broad * 0.72 + fine * 0.13 + soft(p * 1.1) * 0.15;
		float wet = smoothstep(0.505, 0.470, level);
		vec3 mud = mix(vec3(0.050, 0.046, 0.030), vec3(0.122, 0.106, 0.060), level) * (0.6 + fine * 0.85);
		mud = mix(mud, vec3(0.052, 0.074, 0.026) * (0.6 + rich(p * 9.0)), smoothstep(0.55, 0.68, broad) * 0.8);
		vec3 weed = cells(p * 7.0);
		float scum = wet * smoothstep(0.42, 0.62, soft(p * 0.9 + 4.0)) * smoothstep(0.38, 0.25, weed.z);
		vec3 water = mix(vec3(0.030, 0.046, 0.038), vec3(0.012, 0.022, 0.024), smoothstep(0.48, 0.36, level));
		color = mix(mud, mix(water, vec3(0.070, 0.105, 0.032) * (0.6 + weed.y * 0.7), scum), wet);
		float ripple = soft(p * 3.0 + vec2(TIME * 0.12, TIME * 0.07)) + soft(p * 4.3 - vec2(TIME * 0.09, 0.0));
		height = mix(fine * 0.07 + level * 0.12, ripple * 0.010 * (1.0 - scum), wet);
		rough = mix(0.72, mix(0.32, 0.8, scum), wet);
		glow = vec3(0.10, 0.30, 0.16) * wet * (1.0 - scum) * 0.022;
		gap = smoothstep(0.55, 0.47, level) * 0.55;
	} else if (kind == 4) {
		// Mountain: split rock and gravel. Deep down it is still hot.
		vec2 bent = p + (vec2(rich(p * 0.8), rich(p * 0.8 + 6.0)) - 0.5) * 1.1;
		vec3 slab = cells(bent * 0.62), chip = cells(bent * 2.1 + 7.0);
		float split = smoothstep(0.055, 0.012, slab.x), crack = smoothstep(0.05, 0.0, chip.x) * step(0.55, slab.y);
		float layers = 0.5 + 0.5 * sin((p.x * 0.35 + p.y + broad * 3.0) * 5.0 + slab.y * 20.0);
		color = mix(vec3(0.060, 0.047, 0.040), vec3(0.128, 0.098, 0.078), slab.y * 0.6 + broad * 0.4);
		color *= (0.62 + fine * 0.42) * (0.88 + layers * 0.2);
		color = mix(color, vec3(0.120, 0.112, 0.104) * (0.5 + fine), smoothstep(0.64, 0.72, rich(p * 1.4 + 2.0)) * 0.5);
		color *= 1.0 - split * 0.85 - crack * 0.45;
		height = slab.y * 0.10 + fine * 0.032 + layers * 0.015 - split * 0.10;
		float ember = split * smoothstep(0.52, 0.72, rich(p * 0.5 + 12.0));
		glow = vec3(1.0, 0.22, 0.03) * ember * (0.10 + 0.05 * sin(TIME * 0.9 + p.x) + heat * 1.6);
		gap = split * 1.1 + crack * 0.4;
	} else if (kind == 5) {
		// Island: sand with the marks of the wind, and the sea coming and going at the far edge.
		float shore = -p.y - 4.55 + (soft(p * 0.6) - 0.5) * 1.5 + abs(p.x) * 0.05;
		float swell = sin(TIME * 0.55 + soft(p * 0.4) * 5.0) * 0.16;
		float sea = smoothstep(0.0, 0.10, shore + swell), damp = smoothstep(-0.65, 0.05, shore);
		float marks = 0.5 + 0.5 * sin((p.y + rich(p * 0.35) * 3.4 + p.x * 0.12) * 13.0);
		color = mix(vec3(0.098, 0.074, 0.044), vec3(0.142, 0.112, 0.068), broad) * (0.66 + fine * 0.34 + marks * 0.14);
		vec3 shell = cells(p * 2.7 + 8.0);
		color = mix(color, mix(vec3(0.36, 0.31, 0.26), vec3(0.07, 0.06, 0.05), step(0.95, shell.y)), smoothstep(0.075, 0.05, shell.z) * step(0.88, shell.y));
		color *= 1.0 - damp * 0.48;
		float depth = smoothstep(0.0, 2.2, shore + swell);
		float ripple = soft(p * 1.8 + vec2(TIME * 0.16, TIME * 0.10)) + soft(p * 2.7 - vec2(TIME * 0.13, TIME * 0.05));
		vec3 water = mix(vec3(0.050, 0.125, 0.120), vec3(0.008, 0.040, 0.075), depth) * (0.75 + ripple * 0.3);
		float foam = smoothstep(0.13, 0.0, abs(shore + swell - 0.05 + (fine - 0.5) * 0.12)) + smoothstep(0.05, 0.0, abs(shore + swell - 0.55 + (soft(p * 2.0) - 0.5) * 0.7)) * 0.35;
		color = mix(mix(color, water, sea), vec3(0.42, 0.45, 0.43), clamp(foam, 0.0, 1.0) * (0.35 + fine * 0.5));
		height = mix(marks * 0.022 + fine * 0.012, ripple * 0.035, sea);
		rough = mix(mix(0.92, 0.42, damp), 0.14, sea);
		gap = (1.0 - marks) * 0.35 * (1.0 - sea) + foam * 0.4;
	} else if (kind == 6) {
		// Castle: polished flags, and the mage's carpet from one side to the other.
		vec2 tile = p / 1.55 + vec2(0.5, 0.1), at = fract(tile);
		vec2 edge = min(at, 1.0 - at) * 1.55;
		float joint = smoothstep(0.010, 0.035, min(edge.x, edge.y));
		float dark = mod(floor(tile.x) + floor(tile.y), 2.0);
		float vein = smoothstep(0.045, 0.0, abs(rich(p * 0.9 + hash2(floor(tile)) * 9.0) - 0.5));
		vec3 cold = mix(vec3(0.7), livery * 0.8 + 0.25, 0.55);
		color = mix(vec3(0.105), vec3(0.036), dark) * cold * (0.72 + broad * 0.4) + vein * 0.030 * cold;
		color *= 0.35 + joint * 0.65;
		rough = 0.30 + fine * 0.22 + (1.0 - joint) * 0.4;
		height = joint * 0.02;
		gap = (1.0 - joint) * 1.1 + vein * 0.15;
		float across = abs(p.x);
		float cloth = smoothstep(3.55, 3.52, across);
		float weave = 0.80 + 0.12 * sin(p.x * 95.0) * sin(p.y * 95.0) + (fine - 0.5) * 0.45;
		float gold = smoothstep(0.035, 0.0, abs(across - 3.34)) + smoothstep(0.014, 0.0, abs(across - 3.20));
		vec2 knot = abs(fract(p * vec2(0.62, 0.62) + 0.5) - 0.5);
		float figure = smoothstep(0.030, 0.0, abs(knot.x + knot.y - 0.34)) * step(across, 3.05);
		vec3 wool = (livery * 0.17 + 0.008) * weave * (1.0 - figure * 0.32);
		color = mix(color * (1.0 - smoothstep(3.75, 3.52, across) * 0.5), mix(wool, vec3(0.30, 0.20, 0.07) * weave, clamp(gold, 0.0, 1.0)), cloth);
		rough = mix(rough, 0.95, cloth);
		height = mix(height, 0.045 + weave * 0.004, cloth);
		gap = mix(gap, figure * 0.5 + gold * 0.8, cloth);
	} else if (kind == 8) {
		// Inn: floorboards that generations have walked on, darker where the ale was spilled.
		float row = floor(p.y / 0.62), along = p.x + hash2(vec2(row, 3.0)).x * 7.0;
		float board = floor(along / 4.6);
		vec2 at = vec2(fract(along / 4.6) * 4.6, fract(p.y / 0.62) * 0.62), who = hash2(vec2(row, board) + 11.0);
		float edge = min(min(at.y, 0.62 - at.y), min(at.x, 4.6 - at.x));
		float joint = smoothstep(0.004, 0.022, edge);
		float grain = rich(vec2(p.x * 0.55 + who.x * 9.0, p.y * 7.5 + who.y * 5.0)), fibre = rich(vec2(p.x * 1.6, p.y * 26.0) + who * 7.0);
		float knot = length((at - vec2(1.0 + who.x * 2.6, 0.16 + who.y * 0.3)) * vec2(0.55, 1.0));
		float rings = (0.5 + 0.5 * sin(knot * 95.0)) * smoothstep(0.13, 0.02, knot) * step(0.45, who.x);
		color = mix(vec3(0.062, 0.041, 0.026), vec3(0.122, 0.084, 0.054), who.y * 0.6 + grain * 0.5) * (0.62 + fibre * 0.62);
		color *= 1.0 - rings * 0.45;
		float worn = smoothstep(0.42, 0.70, broad);
		color = mix(color, color * 1.28 + 0.008, worn * 0.7);
		// What mugs left behind, now and then.
		vec2 spot = floor(p / 2.7), off = hash2(spot + 40.0);
		float mug = length(p - (spot + 0.25 + off * 0.5) * 2.7);
		float spilled = (smoothstep(0.022, 0.006, abs(mug - 0.17)) * (0.35 + fine) + smoothstep(0.17, 0.12, mug) * 0.25) * step(0.62, off.x);
		color *= 1.0 - clamp(spilled, 0.0, 1.0) * 0.42;
		vec2 nail = vec2(min(at.x, 4.6 - at.x) - 0.11, abs(at.y - 0.31) - 0.17);
		float iron = smoothstep(0.024, 0.016, length(nail));
		color = mix(color * (0.18 + joint * 0.82), vec3(0.030, 0.028, 0.030), iron);
		rough = mix(0.72, 0.46, worn) - spilled * 0.10 + (1.0 - joint) * 0.2;
		height = joint * 0.035 + fibre * 0.010 + who.x * 0.012 - rings * 0.004;
		gap = (1.0 - joint) * 0.9;
	} else {
		// Dungeon: old cobbles, never dry, with moss between them.
		vec3 stone = cells(p * vec2(0.95, 1.15) + (soft(p * 0.8) - 0.5) * 0.3);
		float joint = smoothstep(0.015, 0.11, stone.x);
		float moss = (1.0 - joint * 0.75) * smoothstep(0.42, 0.62, broad + (fine - 0.5) * 0.2);
		color = mix(vec3(0.050, 0.057, 0.061), vec3(0.108, 0.114, 0.112), stone.y) * (0.45 + fine * 0.75);
		color = mix(color * (0.22 + joint * 0.78), vec3(0.022, 0.040, 0.018) * (0.5 + fine), moss * 0.85);
		float wet = smoothstep(0.50, 0.40, broad) * (1.0 - joint * 0.45);
		color *= 1.0 - wet * 0.45;
		rough = mix(0.78, 0.18, wet);
		height = joint * 0.07 + stone.y * 0.05 + fine * 0.03 * (1.0 - wet);
		glow = vec3(0.10, 0.34, 0.36) * (1.0 - joint) * 0.010;
		gap = (1.0 - joint) * 1.0;
	}

	// The side of the ground that faces the light, without a texture for it.
	vec3 dx = dFdx(VERTEX), dy = dFdy(VERTEX);
	vec3 rx = cross(dy, NORMAL), ry = cross(NORMAL, dx);
	float det = dot(dx, rx);
	NORMAL = normalize(abs(det) * NORMAL - sign(det) * (dFdx(height) * rx + dFdy(height) * ry));

	float inlay = inlay_at(p, fine);
	ALBEDO = mix(color, vec3(0.55, 0.40, 0.18), inlay);
	METALLIC = inlay * 0.7;
	ROUGHNESS = mix(rough, 0.38, inlay);
	SPECULAR = 0.35;
	EMISSION = glow + vec3(1.0, 0.28, 0.05) * heat * gap * 0.35 * smoothstep(-1.0, 1.0, p.y) + magic_at(p, inlay, gap);
}
