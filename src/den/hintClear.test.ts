import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hintClearance } from './hintClear';

describe('den hint bar clearance (tutorial banner never overlaps it)', () => {
  it('covers the wrapped bar plus a gap, 0 when hidden', () => {
    // XL text at 1024x700: the bar wraps to two rows and starts at y=557.6
    expect(hintClearance({ top: 557.6, height: 113.8 }, 700)).toBe(153);
    expect(hintClearance({ top: 640, height: 38 }, 700)).toBe(70);
    expect(hintClearance({ top: 0, height: 0 }, 700)).toBe(0);
  });

  it('the banner CSS reads the published clearance (scaled back out of its zoom)', () => {
    const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
    expect(css).toContain('.tutorial-banner { bottom: max(64px, calc(var(--den-hint-clear, 0px) / var(--ui-zoom, 1))); left: max(16px, calc(var(--den-nav-clear, 0px) / var(--ui-zoom, 1))); }');
  });
});
