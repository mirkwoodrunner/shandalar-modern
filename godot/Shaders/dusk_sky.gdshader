shader_type sky;
// Evening over Shandalar: a low sun, long clouds lit from below, and the first stars.
#include "dusk.gdshaderinc"

void sky() {
	vec3 way = normalize(EYEDIR);
	vec3 color = dusk(way);
	if (!AT_CUBEMAP_PASS && way.y > 0.0) {
		vec2 at = way.xz / (way.y + 0.10);
		float cloud = fbm(vec2(at.x * 0.55 + TIME * 0.006, at.y * 1.5));
		float thick = smoothstep(0.50, 0.78, cloud) * smoothstep(0.0, 0.05, way.y) * smoothstep(0.75, 0.25, way.y);
		float lit = pow(max(dot(way, normalize(SUN)), 0.0), 5.0);
		vec3 tint = mix(vec3(0.035, 0.026, 0.07), vec3(1.0, 0.34, 0.16), lit * (1.0 - smoothstep(0.55, 0.85, cloud) * 0.75));
		color = mix(color, tint, thick * 0.8);
		vec2 grid = way.xz / (1.0 + way.y) * 95.0;
		vec2 cell = floor(grid);
		float star = step(0.955, hash(cell));
		float twinkle = 0.7 + 0.3 * sin(TIME * (1.0 + hash(cell + 3.0) * 2.0) + hash(cell + 9.0) * 6.28);
		vec2 off = fract(grid) - 0.3 - 0.4 * vec2(hash(cell + 1.0), hash(cell + 2.0));
		color += vec3(0.75, 0.8, 1.0) * star * twinkle * smoothstep(0.13, 0.0, length(off)) * smoothstep(0.16, 0.45, way.y) * (1.0 - thick);
	}
	COLOR = color;
}
