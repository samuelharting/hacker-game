// Pure line-of-sight math for the garage guard (no three.js), so cover and
// flashlight rules can be unit tested.
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number }

export const SIGHT = 7.5; // flashlight reach (m)
export const CONE = (24 * Math.PI) / 180; // half angle
export const SWEEP = 0.9; // how far he swings the light while stopped (rad)
export const PILLARS: [number, number][] = [];
for (const x of [-9, -3, 3, 9]) for (const z of [-5, 5]) PILLARS.push([x, z]);
export const PILLAR_SIZE = 0.7;
export const pillarBoxes = (): Box[] => PILLARS.map(([x, z]) => ({ minX: x - PILLAR_SIZE / 2, maxX: x + PILLAR_SIZE / 2, minZ: z - PILLAR_SIZE / 2, maxZ: z + PILLAR_SIZE / 2 }));
/** Patrol loop around the central aisle. The cage-side corner sits at x=6 so pillar (9,-5) shades the keypad. */
export const GUARD_ROUTE: { x: number; z: number; wait: number }[] = [
  { x: -10, z: 2.4, wait: 1.6 },
  { x: 6, z: 2.4, wait: 1.2 },
  { x: 6, z: -2.6, wait: 2.2 },
  { x: -10, z: -2.6, wait: 1.4 },
];

/** 2D segment vs boxes (slab test): is anything between a and b? */
export function blocked(ax: number, az: number, bx: number, bz: number, boxes: Box[]): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const b of boxes) {
    let t0 = 0;
    let t1 = 1;
    let hit = true;
    for (const [p, d, lo, hi] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]] as const) {
      if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) { hit = false; break; } continue; }
      let ta = (lo - p) / d;
      let tb = (hi - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) { hit = false; break; }
    }
    if (hit && t1 > 0 && t0 < 1) return true;
  }
  return false;
}

/** Does the flashlight (guard at g, aimed along yaw; yaw 0 = +z) light up the player at p? */
export function lit(g: { x: number; z: number }, yaw: number, p: { x: number; z: number }, boxes: Box[], sneaking = false): boolean {
  const d = Math.hypot(p.x - g.x, p.z - g.z);
  if (d >= (sneaking ? SIGHT * 0.75 : SIGHT)) return false;
  let ang = Math.atan2(p.x - g.x, p.z - g.z) - yaw;
  while (ang > Math.PI) ang -= Math.PI * 2;
  while (ang < -Math.PI) ang += Math.PI * 2;
  if (Math.abs(ang) >= CONE) return false;
  return !blocked(g.x, g.z, p.x, p.z, boxes);
}
