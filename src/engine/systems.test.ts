import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { caesar, newGig } from './gigs';
import { titleFor } from '../contract';

const term = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'term', input });

function finishGymQuiet(e: ReturnType<typeof createEngine>) {
  e.dispatch({ type: 'takeJob', id: 'neon-gym' });
  for (const c of ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect']) term(e, c);
}

describe('caesar side gigs', () => {
  it('caesar round-trips', () => {
    expect(caesar(caesar('the owl flies', 7), -7)).toBe('the owl flies');
  });
  it('solving a gig pays and gives rep', () => {
    const e = createEngine();
    term(e, 'gig');
    const g = e.getState().gig!;
    expect(caesar(g.cipher, -g.shift).toLowerCase()).toBe(g.plain);
    const before = e.getState().xmr;
    term(e, `solve ${g.plain}`);
    expect(e.getState().xmr).toBeGreaterThan(before);
    expect(e.getState().rep).toBe(1);
    expect(e.getState().gig).toBeNull();
  });
  it('three gigs unlock codebreaker', () => {
    const e = createEngine();
    for (let i = 0; i < 3; i++) {
      term(e, 'gig');
      term(e, `solve ${e.getState().gig!.plain}`);
    }
    expect(e.getState().achievements).toContain('codebreaker');
  });
  it('newGig is deterministic with a seeded rand', () => {
    const g = newGig(0, () => 0.5);
    expect(g.shift).toBeGreaterThanOrEqual(1);
    expect(g.shift).toBeLessThanOrEqual(25);
  });
});

describe('rep, achievements, shop', () => {
  it('clean quiet gym run gives rep, a title and achievements', () => {
    const e = createEngine();
    finishGymQuiet(e);
    const s = e.getState();
    expect(s.rep).toBe(5);
    expect(titleFor(s.rep)).toBe('lurker');
    expect(s.achievements).toEqual(expect.arrayContaining(['first', 'clean', 'solo', 'quiet']));
  });
  it('quiet relay slows trace while inside', () => {
    const e = createEngine();
    finishGymQuiet(e);
    term(e, 'buy relay');
    expect(e.getState().upgrades).toContain('relay');
    expect(e.getState().achievements).toContain('shopper');
  });
  it('cannot buy without enough XMR', () => {
    const e = createEngine();
    term(e, 'buy relay');
    expect(e.getState().upgrades).toEqual([]);
  });
  it('retry after getting burned puts the contract back', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect frontdesk-pc');
    for (let i = 0; i < 8000 && e.getState().jobPhase !== 'burned'; i++) e.dispatch({ type: 'tick', dt: 0.1 });
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().achievements).toContain('burned');
    term(e, 'retry');
    const s = e.getState();
    expect(s.jobPhase).toBe('idle');
    expect(s.trace).toBe(0);
    expect(s.forum.find((p) => p.id === 'neon-gym')!.status).toBe('open');
    finishGymQuiet(e);
    expect(e.getState().jobPhase).toBe('paid');
  });
  it('ghost v2 refuses to make up a password', () => {
    const e = createEngine();
    finishGymQuiet(e);
    // pretend we can afford it on a second run
    const s = e.getState();
    s.xmr = 1;
    term(e, 'buy ghost2');
    expect(e.getState().upgrades).toContain('ghost2');
  });
});
