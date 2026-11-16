import { describe, expect, it } from 'vitest';
import { SETTINGS_KEY, createSettings, defaultSettings, parseSettings } from './settings';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

describe('settings', () => {
  it('defaults to large text and follows the OS reduced-motion preference', () => {
    expect(defaultSettings().text).toBe('L');
    expect(parseSettings(null, true).reducedMotion).toBe(true);
    expect(parseSettings(null, false).reducedMotion).toBe(false);
  });
  it('bad or partial data falls back per field', () => {
    expect(parseSettings('{oops')).toEqual(defaultSettings());
    const s = parseSettings(JSON.stringify({ text: 'XXL', volume: 400, crt: 'high', sensitivity: -3, reducedMotion: 'yes' }));
    expect(s).toEqual({ ...defaultSettings(), volume: 100, crt: 'high', sensitivity: 0.4 });
  });
  it('persists under its own key and notifies listeners', () => {
    const store = mem();
    const a = createSettings(store);
    const seen: string[] = [];
    const off = a.subscribe((s) => seen.push(s.text));
    a.set({ text: 'XL', crt: 'off' });
    off();
    a.set({ text: 'S' });
    expect(seen).toEqual(['XL']);
    expect(JSON.parse(store.m.get(SETTINGS_KEY)!).text).toBe('S');
    expect(createSettings(store).get()).toMatchObject({ text: 'S', crt: 'off' });
    expect([...store.m.keys()]).toEqual([SETTINGS_KEY]); // never the game save
  });
  it('storage that throws is not fatal', () => {
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
    const a = createSettings(bad);
    expect(a.get().text).toBe('L');
    expect(a.set({ volume: 10 }).volume).toBe(10);
  });
});
