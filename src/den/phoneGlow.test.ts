import { describe, expect, it } from 'vitest';
import { DM_GLOW_T, dmGlow } from './phoneGlow';

describe('phone DM glow', () => {
  it('rises fast, fades out, and is off once the time runs out', () => {
    expect(dmGlow(DM_GLOW_T)).toBe(0); // the frame it lands
    const peak = dmGlow(DM_GLOW_T - 0.15);
    expect(peak).toBeGreaterThan(0.7);
    expect(dmGlow(0.5)).toBeLessThan(peak);
    expect(dmGlow(0.5)).toBeGreaterThan(dmGlow(0.1));
    expect(dmGlow(0)).toBe(0);
    expect(dmGlow(-1)).toBe(0);
  });
  it('is short (under two seconds) and never brighter than 0.9', () => {
    expect(DM_GLOW_T).toBeLessThan(2);
    for (let left = 0; left <= DM_GLOW_T; left += 0.01) expect(dmGlow(left)).toBeLessThanOrEqual(0.9);
  });
});
