// Test-only helpers (not imported by the game).
import type { Engine } from '../contract';

/** Mark contracts done in place, as if they'd been played (story-order gates check these). */
export function markDone(e: Engine, ...ids: string[]): void {
  for (const p of e.getState().forum) if (ids.includes(p.id)) p.status = 'done';
}
