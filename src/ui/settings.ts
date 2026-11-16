// Player settings (text size, volume, CRT strength, mouse sensitivity, reduced motion).
// Its own localStorage key, so New Game / reset never touches it. The tutorial toggle is
// game state (flags.tutSkipped), so it lives in the save, not here.
import type { StorageLike } from '../engine/save';

export type TextSize = 'S' | 'M' | 'L' | 'XL';
export type CrtLevel = 'off' | 'low' | 'high';
export interface Settings {
  text: TextSize;
  /** 0-100 */
  volume: number;
  crt: CrtLevel;
  /** mouse look multiplier, 0.4-2 */
  sensitivity: number;
  reducedMotion: boolean;
}

export const SETTINGS_KEY = 'undercity.settings.v1';
export const TEXT_SIZES: TextSize[] = ['S', 'M', 'L', 'XL'];
export const CRT_LEVELS: CrtLevel[] = ['off', 'low', 'high'];
/** zoom on the 2D window contents */
export const TEXT_ZOOM: Record<TextSize, number> = { S: 0.9, M: 1, L: 1.15, XL: 1.3 };
/** font scale on the CRT canvases (640x480, so a smaller step) */
export const CANVAS_TEXT: Record<TextSize, number> = { S: 0.9, M: 1, L: 1.12, XL: 1.25 };
export const SENS_MIN = 0.4;
export const SENS_MAX = 2;

/** weak eyes: text defaults to L */
export const defaultSettings = (prefersReduced = false): Settings => ({ text: 'L', volume: 70, crt: 'low', sensitivity: 1, reducedMotion: prefersReduced });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Anything missing or malformed falls back to the default for that field only. */
export function parseSettings(raw: string | null, prefersReduced = false): Settings {
  const d = defaultSettings(prefersReduced);
  if (!raw) return d;
  let o: Record<string, unknown>;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object') return d;
    o = v as Record<string, unknown>;
  } catch {
    return d;
  }
  const num = (v: unknown, lo: number, hi: number, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fb);
  return {
    text: TEXT_SIZES.includes(o.text as TextSize) ? (o.text as TextSize) : d.text,
    volume: Math.round(num(o.volume, 0, 100, d.volume)),
    crt: CRT_LEVELS.includes(o.crt as CrtLevel) ? (o.crt as CrtLevel) : d.crt,
    sensitivity: num(o.sensitivity, SENS_MIN, SENS_MAX, d.sensitivity),
    reducedMotion: typeof o.reducedMotion === 'boolean' ? o.reducedMotion : d.reducedMotion,
  };
}

export interface SettingsStore {
  get(): Settings;
  set(patch: Partial<Settings>): Settings;
  subscribe(fn: (s: Settings) => void): () => void;
}

export function createSettings(store: StorageLike | null, prefersReduced = false): SettingsStore {
  let raw: string | null = null;
  try { raw = store?.getItem(SETTINGS_KEY) ?? null; } catch { raw = null; }
  let cur = parseSettings(raw, prefersReduced);
  const subs = new Set<(s: Settings) => void>();
  return {
    get: () => cur,
    set(patch) {
      cur = parseSettings(JSON.stringify({ ...cur, ...patch }), prefersReduced);
      try { store?.setItem(SETTINGS_KEY, JSON.stringify(cur)); } catch { /* storage optional */ }
      for (const fn of subs) fn(cur);
      return cur;
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

let app: SettingsStore | null = null;
/** The page-wide settings (lazy, so tests and pop-outs never touch storage until asked). */
export function appSettings(): SettingsStore {
  if (app) return app;
  let store: StorageLike | null = null;
  try { store = window.localStorage; } catch { store = null; }
  const prefers = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  app = createSettings(store, prefers);
  return app;
}
