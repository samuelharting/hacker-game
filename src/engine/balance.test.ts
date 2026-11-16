// Balance: play the first three jobs at a human pace (ticks between commands, random
// events pinned) and check the trace curve is tense but fair. Retune here, not by feel alone.
import { describe, expect, it, vi } from 'vitest';
import { createEngine } from './engine';
import { markDone } from './testkit';
import { BIO_B64, SCAM_WALLET, SHARED_HASH } from './missions/moonDaddy';

type E = ReturnType<typeof createEngine>;
const GYM = ['scan', 'connect 10.0.7.12', 'ls', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv list', 'tv set "hi"', 'logs', 'cleanup', 'disconnect'];
const ARCADE = ['cat cases/arcade-kingpin/brief.txt', 'grep KNG cases/arcade-kingpin/scores.log', 'scan', 'connect palace-office', 'login carla Muncher4Life', 'ls', `sql "SELECT * FROM scores WHERE initials = 'KNG'"`, 'ls /var/log/leaderboard', 'grep KNG /var/log/leaderboard/admin-api.log', "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d", 'accuse kev'];
const MOON = ['cd cases/moondaddy', 'ls', 'cat profiles.txt', `echo ${BIO_B64} | base64 -d`, `grep ${SCAM_WALLET} profiles.txt`, 'scan', 'connect undercity-mod', 'login modbot BanHammer!', 'ls', `sql "SELECT handle, last_ip FROM users WHERE pw_hash = '${SHARED_HASH}'"`, 'disconnect', `crack ${SHARED_HASH} crypto-words.txt`, 'accuse grandpa_gains'];
const JOBS = { 'neon-gym': { done: [], rep: 0, cmds: GYM }, 'arcade-kingpin': { done: ['neon-gym'], rep: 3, cmds: ARCADE }, moondaddy: { done: ['neon-gym', 'arcade-kingpin'], rep: 6, cmds: MOON } } as const;

/** seconds of thinking before every command; random events pinned to `rnd` */
function play(id: keyof typeof JOBS, secs: number, rnd = 0.5): { phase: string; trace: number } {
  vi.spyOn(Math, 'random').mockReturnValue(rnd);
  try {
    const j = JOBS[id];
    const e: E = createEngine();
    e.getState().rep = j.rep;
    markDone(e, ...j.done);
    e.dispatch({ type: 'term', input: 'gig' });
    e.dispatch({ type: 'term', input: `solve ${e.getState().gig!.plain}` });
    e.dispatch({ type: 'takeJob', id });
    for (const c of j.cmds) {
      for (let t = 0; t < secs; t += 0.5) e.dispatch({ type: 'tick', dt: 0.5 });
      e.dispatch({ type: 'term', input: c });
    }
    return { phase: e.getState().jobPhase, trace: e.getState().trace };
  } finally {
    vi.restoreAllMocks();
  }
}

describe('balance: first three jobs at human pace', () => {
  it('a steady ~20 s per command clears all three, with real pressure', () => {
    for (const rnd of [0.1, 0.5, 0.9]) {
      for (const id of Object.keys(JOBS) as (keyof typeof JOBS)[]) {
        const r = play(id, 20, rnd);
        expect(r.phase, `${id} rnd ${rnd}`).toBe('paid');
        expect(r.trace, `${id} rnd ${rnd}`).toBeGreaterThan(55);
        expect(r.trace, `${id} rnd ${rnd}`).toBeLessThan(90);
      }
    }
  });
  it('the first job forgives a slow tutorial pace (25 s per command)', () => {
    for (const rnd of [0.1, 0.5, 0.9]) expect(play('neon-gym', 25, rnd).phase).toBe('paid');
  });
  it('fast and focused stays comfortable but never trivial', () => {
    for (const id of Object.keys(JOBS) as (keyof typeof JOBS)[]) {
      const r = play(id, 8);
      expect(r.phase).toBe('paid');
      expect(r.trace).toBeGreaterThan(20);
      expect(r.trace).toBeLessThan(50);
    }
  });
  it('dawdling on later jobs gets you burned (40 s per command)', () => {
    expect(play('arcade-kingpin', 40).phase).toBe('burned');
    expect(play('moondaddy', 40).phase).toBe('burned');
  });
});

describe('stuck nudge', () => {
  it('ghost offers the current hint once after a quiet stretch, sooner on the first job', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    const n = () => e.getState().chat.filter((m) => m.from === 'model' && m.text.startsWith('stuck?')).length;
    for (let t = 0; t < 40; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(0);
    for (let t = 0; t < 10; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(1);
    expect(e.getState().chat.at(-1)!.text).toContain('scan');
    for (let t = 0; t < 120; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(1); // once per stage
    e.dispatch({ type: 'term', input: 'scan' }); // progress resets the clock
    for (let t = 0; t < 50; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(2);
    expect(e.getState().chat.at(-1)!.text).toContain('front desk');
  });
  it('stays quiet between contracts', () => {
    const e = createEngine();
    for (let t = 0; t < 300; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(e.getState().chat.filter((m) => m.text.startsWith('stuck?'))).toHaveLength(0);
  });
});
