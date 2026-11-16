import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { withAutosave } from './autosave';
import { SAVE_KEY, SAVE_VERSION, parseSave, readSave, toSave, type StorageLike } from './save';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const gym = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'cleanup', 'disconnect'];
function memStore(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

describe('save / load', () => {
  it('round trip: finished gym job comes back done, with rep, wallet and achievements', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store);
    a.game.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => a.game.dispatch({ type: 'term', input: c }));
    const before = a.game.getState();
    expect(before.jobPhase).toBe('paid');
    const saved = readSave(store)!;
    expect(saved.v).toBe(SAVE_VERSION);
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: saved });
    const s = e2.getState();
    expect(s.rep).toBe(before.rep);
    expect(s.xmr).toBe(before.xmr);
    expect(s.achievements).toEqual(before.achievements);
    expect(s.forum.find((p) => p.id === 'neon-gym')!.status).toBe('done');
    expect(s.forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open');
    expect(s.activeJobId).toBeNull();
    expect(s.jobPhase).toBe('idle');
  });

  it('a contract you were in the middle of goes back on the board', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: toSave(e.getState()) });
    expect(e2.getState().forum.find((p) => p.id === 'neon-gym')!.status).toBe('open');
    expect(e2.getState().activeJobId).toBeNull();
    e2.dispatch({ type: 'takeJob', id: 'neon-gym' });
    expect(e2.getState().activeJobId).toBe('neon-gym');
  });

  it('corrupt JSON or another version is ignored', () => {
    expect(parseSave('{not json')).toBeNull();
    expect(parseSave(JSON.stringify({ ...toSave(createEngine().getState()), v: 999 }))).toBeNull();
    expect(parseSave(JSON.stringify({ v: SAVE_VERSION, xmr: 'lots' }))).toBeNull();
    expect(parseSave(null)).toBeNull();
    const store = memStore();
    store.setItem(SAVE_KEY, '}}}');
    expect(readSave(store)).toBeNull();
  });

  it('blocked storage never throws', () => {
    const angry: StorageLike = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readSave(angry)).toBeNull();
    const a = withAutosave(createEngine(), angry);
    expect(() => a.game.dispatch({ type: 'takeJob', id: 'neon-gym' })).not.toThrow();
    expect(() => a.clear()).not.toThrow();
  });

  it('autosave waits for the boot choice, skips idle ticks, and reset leaves a fresh save', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store, { enabled: false });
    a.game.dispatch({ type: 'takeJob', id: 'neon-gym' });
    expect(store.map.has(SAVE_KEY)).toBe(false);
    a.enable();
    expect(store.map.has(SAVE_KEY)).toBe(true);
    const n = a.saves;
    a.game.dispatch({ type: 'tick', dt: 0.1 });
    expect(a.saves).toBe(n);
    gym.forEach((c) => a.game.dispatch({ type: 'term', input: c }));
    expect(readSave(store)!.rep).toBeGreaterThan(0);
    a.game.dispatch({ type: 'term', input: 'reset' });
    expect(readSave(store)!.rep).toBe(0);
    expect(readSave(store)!.forum['neon-gym']).toBe('open');
  });

  it('saved statuses only overlay posts that still exist; new gates come from the build', () => {
    const e = createEngine();
    const sv = toSave(e.getState());
    sv.forum = { 'neon-gym': 'done', 'gone-contract': 'done' };
    sv.rep = 3;
    e.dispatch({ type: 'load', save: sv });
    expect(e.getState().forum.some((p) => p.id === 'gone-contract')).toBe(false);
    expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open'); // gate re-checked on load
  });
  it('the ghost probe on page load never writes a save (no phantom Continue for new players)', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store);
    a.game.dispatch({ type: 'aiInfo', configured: false });
    a.game.dispatch({ type: 'tick', dt: 0.5 });
    expect(store.map.has(SAVE_KEY)).toBe(false);
  });
});
