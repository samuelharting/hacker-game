import { describe, expect, it } from 'vitest';
import { GUARD_ROUTE, SWEEP, lit, pillarBoxes } from './garageSight';

const boxes = pillarBoxes();
const facing = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z);

describe('garage flashlight line of sight', () => {
  const g = { x: 0, z: 0 };
  it('lights you up in the open, inside the cone and in range', () => {
    expect(lit(g, 0, { x: 0, z: 5 }, boxes)).toBe(true);
  });
  it('a pillar between you and him hides you', () => {
    // pillar (3,5): guard at (3,0) looking +z, player right behind the pillar
    expect(lit({ x: 3, z: 0 }, 0, { x: 3, z: 6.2 }, boxes)).toBe(false);
    expect(lit({ x: 3, z: 0 }, 0, { x: 4.2, z: 6.2 }, boxes)).toBe(true); // step out and you're seen
  });
  it('outside the cone or out of range is safe, sneaking shortens his reach', () => {
    expect(lit(g, 0, { x: 4, z: 1 }, boxes)).toBe(false);
    expect(lit(g, 0, { x: 0, z: 8 }, boxes)).toBe(false);
    expect(lit(g, 0, { x: 0, z: 6.5 }, boxes, true)).toBe(false);
  });
  it('the keypad by the cage is never lit from anywhere on his loop, even mid-sweep', () => {
    const keypad = { x: 11.9, z: -6.9 };
    for (let i = 0; i < GUARD_ROUTE.length; i++) {
      const a = GUARD_ROUTE[i];
      const b = GUARD_ROUTE[(i + 1) % GUARD_ROUTE.length];
      const yaw = facing(a, b);
      for (let k = 0; k <= 20; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / 20, z: a.z + ((b.z - a.z) * k) / 20 };
        for (let s = -1; s <= 1; s += 0.1) expect(lit(p, yaw + s * SWEEP, keypad, boxes), `from ${p.x},${p.z}`).toBe(false);
      }
    }
  });
});
