// Save / load of campaign progress. Pure functions; the storage itself is injected
// (localStorage in the browser, a Map in tests). Fictional game data only.
import type { GameState, SaveData } from '../contract';

export const SAVE_KEY = 'undercity.save';
export const SAVE_VERSION = 1;
/** flags that outlive a single contract */
export const PERSIST_FLAGS: string[] = ['tutLooked', 'tutSkipped', 'tutDone'];

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function toSave(s: GameState, now = Date.now()): SaveData {
  const flags: Record<string, boolean> = {};
  for (const k of PERSIST_FLAGS) if (s.flags[k]) flags[k] = true;
  return {
    v: SAVE_VERSION,
    at: now,
    xmr: s.xmr,
    rep: s.rep,
    upgrades: [...s.upgrades],
    achievements: [...s.achievements],
    gigsSolved: s.gigsSolved,
    ending: s.ending,
    forum: Object.fromEntries(s.forum.map((p) => [p.id, p.status])),
    flags,
    terminal: s.terminal.slice(-30),
    chat: s.chat.slice(-20),
  };
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);

/** Parse + validate. Corrupt JSON or another version -> null (the game starts fresh). */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<SaveData>;
    if (!d || typeof d !== 'object' || d.v !== SAVE_VERSION) return null;
    if (!isNum(d.xmr) || !isNum(d.rep) || !d.forum || typeof d.forum !== 'object') return null;
    return {
      v: SAVE_VERSION,
      at: isNum(d.at) ? d.at : 0,
      xmr: d.xmr,
      rep: d.rep,
      upgrades: strs(d.upgrades),
      achievements: strs(d.achievements),
      gigsSolved: isNum(d.gigsSolved) ? d.gigsSolved : 0,
      ending: d.ending === 'expose' || d.ending === 'dark' || d.ending === 'flip' ? d.ending : null,
      forum: d.forum as SaveData['forum'],
      flags: d.flags && typeof d.flags === 'object' ? (d.flags as Record<string, boolean>) : {},
      terminal: Array.isArray(d.terminal) ? d.terminal.filter((l) => l && typeof l.text === 'string').slice(-30) : [],
      chat: Array.isArray(d.chat) ? d.chat.filter((m) => m && typeof m.text === 'string').slice(-20) : [],
    };
  } catch {
    return null;
  }
}

/** Lay saved progress over a fresh state. Posts match by id and only take their status,
 *  so new contracts and changed gates come from the current build. */
export function applySave(fresh: GameState, d: SaveData): GameState {
  const flags = { ...fresh.flags };
  for (const k of PERSIST_FLAGS) if (d.flags[k]) flags[k] = true;
  return {
    ...fresh,
    xmr: d.xmr,
    rep: d.rep,
    upgrades: d.upgrades,
    achievements: d.achievements,
    gigsSolved: d.gigsSolved,
    ending: d.ending,
    flags,
    forum: fresh.forum.map((p) => {
      const st = d.forum[p.id];
      // a contract you were in the middle of (or burned on) goes back on the board
      if (st === 'done') return { ...p, status: 'done' };
      if (st === 'taken' || st === 'open') return { ...p, status: 'open' };
      return p;
    }),
    terminal: [...d.terminal, { kind: 'sys', text: '[save] progress restored. any contract you were in the middle of is back on the board.' }],
    chat: d.chat.length ? d.chat : fresh.chat,
  };
}

export function readSave(store: StorageLike | null): SaveData | null {
  if (!store) return null;
  try {
    return parseSave(store.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}
export function writeSave(store: StorageLike | null, s: GameState): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(toSave(s)));
    return true;
  } catch {
    return false;
  }
}
export function clearSave(store: StorageLike | null): void {
  try {
    store?.removeItem(SAVE_KEY);
  } catch {
    /* storage blocked: nothing to clear */
  }
}

/** One-line summary for the boot menu. */
export function saveSummary(d: SaveData, total: number): string {
  const done = Object.values(d.forum).filter((st) => st === 'done').length;
  return `rep ${d.rep}  ·  ${d.xmr.toFixed(3)} XMR  ·  ${done}/${total} contracts${d.ending ? `  ·  ending: ${d.ending}` : ''}`;
}
