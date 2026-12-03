// Save / load of campaign progress. Pure functions; the storage itself is injected
// (localStorage in the browser, a Map in tests). Fictional game data only.
import type { GameState, GhostMemory, JobSave, SaveData } from '../contract';
import { freshStats, parseStats } from './stats';

export const SAVE_KEY = 'undercity.save';
export const SAVE_VERSION = 1;
/** flags that outlive a single contract */
export const PERSIST_FLAGS: string[] = ['tutLooked', 'tutSkipped', 'tutDone'];

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function toSave(s: GameState, now = Date.now(), job: JobSave | null = null): SaveData {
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
    job,
    ghost: { slips: s.ghost.slips, caught: s.ghost.caught, cases: s.ghost.cases.slice(-20).map((c) => ({ ...c })) },
    stats: parseStats(s.stats),
  };
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : []);
const pick = <T>(x: unknown, ok: (v: unknown) => v is T): Record<string, T> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, v]) => ok(v))) as Record<string, T>) : {};
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStr = (v: unknown): v is string => typeof v === 'string';

const JOB_PHASES: GameState['jobPhase'][] = ['briefed', 'recon', 'inside', 'exfil'];

/** A corrupt job snapshot only drops the job (that contract goes back on the board), never the whole save. */
export function parseJob(x: unknown): JobSave | null {
  if (!x || typeof x !== 'object') return null;
  const j = x as Partial<JobSave>;
  if (typeof j.id !== 'string' || !JOB_PHASES.includes(j.phase as GameState['jobPhase']) || !isNum(j.trace) || !Array.isArray(j.objectives)) return null;
  const g = j.garage as Partial<NonNullable<JobSave['garage']>> | null | undefined;
  return {
    id: j.id,
    phase: j.phase as GameState['jobPhase'],
    trace: Math.max(0, Math.min(99, j.trace)),
    objectives: j.objectives.filter((o) => o && typeof o.id === 'string' && typeof o.text === 'string').map((o) => ({ id: o.id, text: o.text, done: !!o.done })),
    log: strs(j.log).slice(-50),
    flags: pick(j.flags, isBool),
    connected: typeof j.connected === 'string' ? j.connected : null,
    authed: strs(j.authed),
    roots: strs(j.roots),
    users: pick(j.users, isStr),
    found: strs(j.found),
    cwd: pick(j.cwd, isStr),
    marks: pick(j.marks, isStr),
    bits: pick(j.bits, isBool),
    nums: pick(j.nums, isNum),
    tvMsg: typeof j.tvMsg === 'string' ? j.tvMsg.slice(0, 80) : null,
    accused: typeof j.accused === 'string' ? j.accused : null,
    garage: g && typeof g === 'object' ? { notes: strs(g.notes), opened: !!g.opened, spotted: isNum(g.spotted) ? g.spotted : 0, wrong: isNum(g.wrong) ? g.wrong : 0 } : null,
  };
}

export function parseGhost(x: unknown): GhostMemory {
  const g = (x && typeof x === 'object' ? x : {}) as Partial<GhostMemory>;
  const slips = isNum(g.slips) ? Math.max(0, g.slips) : 0;
  return {
    slips,
    caught: isNum(g.caught) ? Math.max(0, Math.min(slips, g.caught)) : 0,
    cases: Array.isArray(g.cases)
      ? g.cases.filter((c) => c && typeof c.id === 'string').slice(-20).map((c) => ({ id: c.id, win: !!c.win, slips: isNum(c.slips) ? c.slips : 0, caught: isNum(c.caught) ? c.caught : 0 }))
      : [],
  };
}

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
      job: parseJob(d.job),
      ghost: parseGhost(d.ghost),
      stats: parseStats(d.stats),
    };
  } catch {
    return null;
  }
}

/** Lay saved progress over a fresh state. Posts match by id and only take their status,
 *  so new contracts and changed gates come from the current build. The engine resumes `d.job` itself. */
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
    ghost: d.ghost ? parseGhost(d.ghost) : fresh.ghost,
    stats: d.stats ? parseStats(d.stats) : freshStats(),
    flags,
    forum: fresh.forum.map((p) => {
      const st = d.forum[p.id];
      // the contract in progress stays taken (the engine resumes it); a burned one goes back on the board
      if (st === 'done') return { ...p, status: 'done' };
      if (st === 'taken' && d.job?.id === p.id) return { ...p, status: 'taken' };
      // Re-evaluate unfinished contracts against the current build's rep/story gates.
      return p;
    }),
    terminal: [...d.terminal, { kind: 'sys', text: '[save] progress restored.' }],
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
export function writeSave(store: StorageLike | null, s: GameState, job: JobSave | null = null): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(toSave(s, Date.now(), job)));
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
  return `rep ${d.rep}  ·  ${d.xmr.toFixed(3)} XMR  ·  ${done}/${total} contracts${d.job ? '  ·  mid-contract' : ''}${d.ending ? `  ·  ending: ${d.ending}` : ''}`;
}
