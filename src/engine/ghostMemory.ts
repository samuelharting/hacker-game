// ghost's long-term memory: which cases you've closed together and how often you
// caught its slips. Plain JSON in GameState (saved with the campaign). Pure helpers.
import type { GhostMemory } from '../contract';

export function freshMemory(): GhostMemory {
  return { slips: 0, caught: 0, cases: [] };
}

/** 0..100: share of ghost's slips you caught. null until it has slipped at least once. */
export function trustScore(m: GhostMemory): number | null {
  if (!m.slips) return null;
  return Math.round((Math.min(m.caught, m.slips) / m.slips) * 100);
}

export function trustLabel(m: GhostMemory): string {
  const t = trustScore(m);
  if (t === null) return 'no slips yet';
  if (t >= 75) return 'you keep me honest';
  if (t >= 40) return 'you check me sometimes';
  return 'you trust me too much';
}

/** short names ghost uses when it talks about an old case */
const NICK: Record<string, string> = {
  'neon-gym': 'the gym TVs',
  'arcade-kingpin': "carla's arcade",
  moondaddy: 'the moondaddy scam',
  'dead-air': 'the radio station',
  'parking-garage': 'the garage',
  'who-set-you-up': 'the frame job',
  'blue-gym': 'the blue team gym case',
};
/** what the old case taught that helps on the new one */
const LINKS: Record<string, { from: string; line: string }[]> = {
  moondaddy: [{ from: 'arcade-kingpin', line: "same move as carla's arcade: let the data rat them out. sort, count, then look at the odd one." }],
  'dead-air': [
    { from: 'neon-gym', line: 'remember the gym capture? plain text on the wire. bet this one is the same.' },
    { from: 'moondaddy', line: "the moondaddy bio was base64 pretending to be a secret. watch for that again." },
  ],
  'parking-garage': [{ from: 'dead-air', line: 'no network this time. the radio job was all packets, this one is all feet.' }],
  'who-set-you-up': [{ from: 'neon-gym', line: 'this goes back to the gym job. somebody planned that night before we did.' }],
  'blue-gym': [{ from: 'neon-gym', line: 'we were the intruders here last time. now we read the alerts we caused.' }],
};

export const nick = (id: string) => NICK[id] ?? id;

/** One line ghost says when you take a job, referencing a past case. null on the very first job. */
export function memoryIntro(m: GhostMemory, jobId: string): string | null {
  const done = m.cases.filter((c) => c.win);
  const link = (LINKS[jobId] ?? []).find((l) => done.some((c) => c.id === l.from));
  if (link) return link.line;
  const burned = [...m.cases].reverse().find((c) => !c.win && c.id !== jobId);
  if (burned) return `last time we got burned on ${nick(burned.id)}. slower this time.`;
  const last = done.at(-1);
  if (last && last.id !== jobId) return `last one was ${nick(last.id)}. new job, same rule: look before you touch anything.`;
  return null;
}

/** Extra line on a hint, based on how you treat ghost's slips. */
export function trustAside(m: GhostMemory): string {
  const t = trustScore(m);
  if (t === null) return '';
  const lastCaught = [...m.cases].reverse().find((c) => c.caught > 0);
  if (t < 40) return ` and double check what i run. you've caught ${m.caught} of my ${m.slips} slips so far.`;
  if (lastCaught && t >= 75) return ` (you caught me fudging a flag on ${nick(lastCaught.id)}. keep doing that.)`;
  return '';
}

/** Compact line for the real-model prompt. */
export function memoryContext(m: GhostMemory): string {
  const cases = m.cases.slice(-6).map((c) => `${nick(c.id)} (${c.win ? 'closed' : 'burned'})`).join(', ');
  const t = trustScore(m);
  return `ghost memory: past cases: ${cases || 'none yet'}. player caught ${m.caught}/${m.slips} of your slips${t === null ? '' : ` (${t}%)`}.`;
}

/** When there's no trust remark to make, a hint can still lean on a past case (once per job). */
export function caseAside(m: GhostMemory, jobId: string): string {
  const done = m.cases.filter((c) => c.win && c.id !== jobId);
  const link = (LINKS[jobId] ?? []).find((l) => done.some((c) => c.id === l.from));
  if (link) return ` (${nick(link.from)} taught us this one.)`;
  const last = done.at(-1);
  return last ? ` same as ${nick(last.id)}: check each step before the next.` : '';
}
