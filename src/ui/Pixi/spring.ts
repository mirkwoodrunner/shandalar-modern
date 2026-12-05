// Damped spring used for every card motion on the Pixi board.
// Pure and deterministic. Presentation only: nothing here touches game logic.

export interface Spring {
  v: number;   // current value
  vel: number; // velocity per second
  t: number;   // target
}

export function makeSpring(v: number): Spring {
  return { v, vel: 0, t: v };
}

/**
 * Advance one spring by dt seconds.
 * omega: stiffness as angular frequency (rad/s). zeta: damping ratio
 * (1 = critically damped, below 1 overshoots a little).
 * Sub-steps keep it stable on long frames.
 */
export function stepSpring(s: Spring, dt: number, omega = 16, zeta = 0.82): void {
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const acc = -2 * zeta * omega * s.vel - omega * omega * (s.v - s.t);
    s.vel += acc * h;
    s.v += s.vel * h;
  }
  if (Math.abs(s.v - s.t) < 1e-3 && Math.abs(s.vel) < 1e-3) {
    s.v = s.t;
    s.vel = 0;
  }
}

export function snapSpring(s: Spring, v: number): void {
  s.v = v;
  s.t = v;
  s.vel = 0;
}

/** True once the spring is effectively at rest on its target. */
export function springSettled(s: Spring, eps = 0.5): boolean {
  return Math.abs(s.v - s.t) < eps && Math.abs(s.vel) < eps * 4;
}

/** Shortest-path angle target so a spring never spins the long way round. */
export function nearestAngle(current: number, target: number): number {
  const twoPi = Math.PI * 2;
  let d = (target - current) % twoPi;
  if (d > Math.PI) d -= twoPi;
  if (d < -Math.PI) d += twoPi;
  return current + d;
}
