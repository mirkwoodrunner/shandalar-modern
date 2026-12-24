// The evening sky of the title screen, shared by the sky and the sea that mirrors it.
const vec3 SUN = vec3(0.13, 0.055, -0.99);

// Without a sine: neighbouring cells must get exactly the same number for the corner they share.
float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.27 + noise(p * 4.3 + 3.0) * 0.15 + noise(p * 8.7) * 0.08; }

vec3 dusk(vec3 way) {
	float up = max(way.y, 0.0);
	float near = max(dot(normalize(way), normalize(SUN)), 0.0);
	float side = 0.5 + 0.5 * dot(normalize(way.xz + vec2(0.0, 1e-5)), normalize(SUN.xz));
	vec3 low = mix(vec3(0.16, 0.085, 0.17), vec3(0.95, 0.36, 0.13), pow(side, 9.0));
	vec3 middle = mix(vec3(0.075, 0.045, 0.13), vec3(0.34, 0.10, 0.16), pow(side, 5.0));
	vec3 sky = mix(low, middle, smoothstep(0.0, 0.17, up));
	sky = mix(sky, vec3(0.028, 0.024, 0.085), smoothstep(0.1, 0.42, up));
	sky = mix(sky, vec3(0.006, 0.007, 0.028), smoothstep(0.4, 0.95, up));
	return sky + vec3(1.0, 0.5, 0.2) * (pow(near, 60.0) * 0.32 + pow(near, 900.0) * 1.6);
}
