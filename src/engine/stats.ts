// Player stats for the Profile tab: plain numbers kept in GameState and the save.
import type { PlayerStats } from '../contract';

const MAX_VERBS = 40;
const VERB = /^[a-z][a-z0-9_-]{0,15}$/;

export const freshStats = (): PlayerStats => ({ jobsClosed: 0, burns: 0, playT: 0, commands: 0, verbs: {}, fastest: {} });

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
const numMap = (x: unknown, max: number): Record<string, number> => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(x as Record<string, unknown>).slice(0, max)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = v;
  return out;
};

/** Sanitise saved stats; anything missing or corrupt reads as zero. */
export function parseStats(x: unknown): PlayerStats {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  return {
    jobsClosed: Math.floor(num(o.jobsClosed)),
    burns: Math.floor(num(o.burns)),
    playT: num(o.playT),
    commands: Math.floor(num(o.commands)),
    verbs: Object.fromEntries(Object.entries(numMap(o.verbs, MAX_VERBS)).filter(([k, v]) => VERB.test(k) && v >= 1).map(([k, v]) => [k, Math.floor(v)])),
    fastest: numMap(o.fastest, 60),
  };
}

/** One command the player typed: bump the total and its verb (first word, lowercased). */
export function countCommand(st: PlayerStats, input: string): PlayerStats {
  const verb = input.trim().split(/[\s|]+/)[0]?.toLowerCase() ?? '';
  if (!verb) return st;
  const verbs = { ...st.verbs };
  if (VERB.test(verb) && (verb in verbs || Object.keys(verbs).length < MAX_VERBS)) verbs[verb] = (verbs[verb] ?? 0) + 1;
  return { ...st, commands: st.commands + 1, verbs };
}

/** Most-typed verb; ties go to the alphabetically first. */
export function favoriteCommand(st: PlayerStats): { verb: string; count: number } | null {
  const best = Object.entries(st.verbs).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? { verb: best[0], count: best[1] } : null;
}

/** A clean run's time; keeps only the fastest per job. */
export function recordRun(st: PlayerStats, id: string, seconds: number): PlayerStats {
  const prev = st.fastest[id];
  if (prev !== undefined && prev <= seconds) return st;
  return { ...st, fastest: { ...st.fastest, [id]: Math.round(seconds * 10) / 10 } };
}

/** 3725 -> "1h 02m", 95 -> "1m 35s", 12.4 -> "12s" */
export function fmtDuration(sec: number): string {
  const t = Math.floor(sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}
