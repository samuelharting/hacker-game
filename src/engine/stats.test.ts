import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { parseSave, toSave } from './save';
import { countCommand, favoriteCommand, fmtDuration, freshStats, parseStats, recordRun } from './stats';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const tick = (e: E, sec: number) => { for (let i = 0; i < sec * 10; i++) e.dispatch({ type: 'tick', dt: 0.1 }); };
const gym = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect'];

describe('player stats', () => {
  it('counts typed commands per verb, favorite has a stable tie-break', () => {
    let st = freshStats();
    for (const c of ['scan', 'SCAN -p 22', 'cat a | grep b', 'ls', '   ']) st = countCommand(st, c);
    expect(st.commands).toBe(4);
    expect(st.verbs).toEqual({ scan: 2, cat: 1, ls: 1 });
    expect(favoriteCommand(st)).toEqual({ verb: 'scan', count: 2 });
    expect(favoriteCommand(countCommand(countCommand(freshStats(), 'ls'), 'cat'))!.verb).toBe('cat');
    expect(favoriteCommand(freshStats())).toBeNull();
  });

  it('caps the verb map so junk input cannot bloat the save', () => {
    let st = freshStats();
    for (let i = 0; i < 100; i++) st = countCommand(st, `junk${i}`);
    st = countCommand(st, '$$$');
    expect(Object.keys(st.verbs)).toHaveLength(40);
    expect(st.commands).toBe(101);
  });

  it('keeps only the fastest run', () => {
    let st = recordRun(freshStats(), 'neon-gym', 90);
    st = recordRun(st, 'neon-gym', 120);
    expect(st.fastest['neon-gym']).toBe(90);
    expect(recordRun(st, 'neon-gym', 60.04).fastest['neon-gym']).toBe(60);
  });

  it('engine tracks a clean gym run: closed, time played, fastest run, commands; ghost runs do not count', () => {
    const e = createEngine();
    tick(e, 5); // idle time counts as played, not toward a run
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c, i) => { term(e, c); if (i < 2) tick(e, 2); });
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.stats.jobsClosed).toBe(1);
    expect(s.stats.burns).toBe(0);
    expect(s.stats.commands).toBe(gym.length);
    expect(s.stats.playT).toBeCloseTo(9, 1);
    expect(s.stats.fastest['neon-gym']).toBeCloseTo(4, 1);
    e.dispatch({ type: 'chat', input: 'scan the network for me' });
    expect(e.getState().stats.commands).toBe(gym.length);
  });

  it('counts a burn and records no run time for it', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect 10.0.7.12');
    tick(e, 600);
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().stats.burns).toBe(1);
    expect(e.getState().stats.fastest).toEqual({});
  });

  it('round-trips through the save; a resumed job keeps its run clock', () => {
    const e = createEngine();
    term(e, 'help');
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    tick(e, 30);
    const raw = JSON.stringify(toSave(e.getState(), 0, e.jobSnapshot()));
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: parseSave(raw)! });
    expect(e2.getState().stats.commands).toBe(1);
    expect(e2.getState().stats.playT).toBeCloseTo(30, 1);
    gym.forEach((c) => term(e2, c));
    expect(e2.getState().jobPhase).toBe('paid');
    expect(e2.getState().stats.fastest['neon-gym']).toBeGreaterThanOrEqual(30);
  });

  it('an old save without stats loads as zeros; corrupt values are sanitised', () => {
    const d = toSave(createEngine().getState(), 0);
    delete (d as { stats?: unknown }).stats;
    const e = createEngine();
    e.dispatch({ type: 'load', save: parseSave(JSON.stringify(d))! });
    expect(e.getState().stats).toEqual(freshStats());
    expect(parseStats({ jobsClosed: -3, burns: 'x', playT: Infinity, commands: 2.7, verbs: { scan: 3, 'bad key!': 9, ls: -1 }, fastest: { a: 12, b: 'no', c: 0, d: -4 } }))
      .toEqual({ jobsClosed: 0, burns: 0, playT: 0, commands: 2, verbs: { scan: 3 }, fastest: { a: 12, c: 0 } });
  });

  it('formats durations', () => {
    expect(fmtDuration(12.4)).toBe('12s');
    expect(fmtDuration(95)).toBe('1m 35s');
    expect(fmtDuration(3725)).toBe('1h 02m');
  });
});
