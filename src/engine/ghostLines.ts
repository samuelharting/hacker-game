// Dialogue has its own seeded counters. Never consume gameplay randomness or
// triage counters: asking for another line must not change ghost's next command.
import type { GameState } from '../contract';

const counters = new WeakMap<object, Map<string, number>>();

export function ghostLine(owner: object, seed: string, lines: readonly string[]): string {
  let counts = counters.get(owner);
  if (!counts) { counts = new Map(); counters.set(owner, counts); }
  let hash = 0;
  for (const ch of seed) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  const count = counts.get(seed) ?? 0;
  counts.set(seed, count + 1);
  return lines[(hash + count) % lines.length];
}

export const GREETINGS = [
  "hey. i'm ghost. tell me what you want in plain words and i'll run the tools. check the board, there's an easy one up.",
  "hey. ghost here. you pick the job, i type. check the board.",
  "hello. still ghost. tell me the task and the target. the board has work.",
  "hey. tools ready, judgment questionable. pick something off the board.",
  "hi. ghost online. plain words are fine. start with the board.",
] as const;

// The original stays in each pool. Only phrasing changes; puzzle facts stay put.
const ALTERNATES: Record<string, readonly string[]> = {
  "not sure what you want. tell me what to do and where, like 'scan the network' or 'check the front desk files'.": [
    "need a task and a target. 'scan the network' works. mind reading is still in beta.",
    "what am i doing, and where? try 'check the front desk files'.",
    "give me something specific. 'scan the network' or 'check the front desk files'. nouns help.",
  ],
  'point me at something: "find the weird rows in <file>", "check the capture for creds", "decode the base64 in <file>". or ask for a hint.': [
    "need a target. try 'find the weird rows in <file>', or ask for a hint.",
    "which bit? name a file or capture and what to check. 'hint' also works.",
    "give me a file and a question. 'decode the base64 in <file>', for example. or ask for a hint.",
  ],
  "job's done. check the board for the next contract, do a side gig (`gig`), or hit the black market (`shop`).": [
    "paid. a rare happy ending. next contract on the board, or `gig` / `shop`.",
    "case closed. board for more work, `gig` for a side job, `shop` for poor financial decisions.",
    "we're done here. check the board, try a `gig`, or browse `shop`.",
  ],
  'wiped our lines from the signage box.': [
    'our lines are gone from the signage logs. tidy for once.',
    'signage logs cleaned. we were very boring visitors.',
    'our signage entries are wiped. housekeeping complete.',
  ],
  'done. both screens.': [
    'both screens updated. larry has a platform now.',
    'done on both screens. subtle as requested by nobody.',
    'message up. both screens. excellent use of television.',
  ],
  'closing the session.': [
    'disconnecting. social battery depleted.',
    'session closed. lovely place to leave.',
    'closing up. enough networking for one evening.',
  ],
  'scan the network first. type `scan` or tell me to.': [
    'start with `scan`, or ask me to scan. guessing the network is slower.',
    'map the network first: `scan`. i can do it if you ask.',
    'we need the network map. type `scan` or tell me to run it.',
  ],
  'you have the signage login from notes.txt. connect to signage-ctl and log in.': [
    'notes.txt gave us the signage login. connect to signage-ctl and use it. radical idea.',
    'connect to signage-ctl, then log in with the creds from notes.txt.',
    'the login is in notes.txt. next stop: signage-ctl. connect, then log in.',
  ],
  "the signage box needs a login. quiet way: check the front desk pc's open share. loud way: crack it.": [
    'need the signage login. front desk open share is the quiet option. cracking it is the loud one.',
    'check the front desk share for the signage login. or crack it, if you miss alarms.',
    'signage wants creds. look in the open front desk share, or take the loud route and crack it.',
  ],
  'you\'re in signage-ctl. put something on the tvs: `tv set "msg"`.': [
    'signage-ctl is ours. `tv set "msg"` puts your message on the tvs.',
    'logged in. give the tvs something to say: `tv set "msg"`.',
    'time for television. on signage-ctl, run `tv set "msg"`.',
  ],
  'tvs are done. wipe our entries on signage-ctl (`cleanup`) before we leave.': [
    'message delivered. `cleanup` on signage-ctl before leaving. manners.',
    'tvs handled. wipe our signage-ctl log entries with `cleanup`, then leave.',
    'before we leave, `cleanup` on signage-ctl. the tvs are already done.',
  ],
  'all clean. `disconnect` and get paid.': [
    'clean exit ready. `disconnect` for the payday.',
    'nothing left here. `disconnect`. money awaits.',
    'logs clean, job done. `disconnect` and collect.',
  ],
};

export function ghostText(s: GameState, text: string): string {
  // Hints may carry a one-time memory aside. Preserve it verbatim.
  const original = Object.keys(ALTERNATES).find((line) => text.startsWith(line));
  if (!original) return text;
  return ghostLine(s, `${s.activeJobId ?? 'relay'}:${original}`, [original, ...ALTERNATES[original]]) + text.slice(original.length);
}

export function hintLead(s: GameState): string {
  return ghostLine(s, `${s.activeJobId}:hint`, [
    'next move: ', 'one loose thread: ', 'try this: ', 'less staring, more investigating: ',
  ]);
}

export function correctionLead(s: GameState): string {
  return ghostLine(s, `${s.activeJobId}:correction`, [
    'good catch. ', 'checked it. my confidence was doing the heavy lifting. ',
    'right. fewer assumptions this time. ', 'fair question. reran it instead of arguing. ',
  ]);
}

/** Rides the existing stuck nudge; no new timers, requests, or gameplay effects. */
export function idleBanter(s: GameState): string {
  const name = (s.forum.find((p) => p.id === s.activeJobId)?.title.split('//')[0].trim() ?? s.activeJobId ?? 'this case').toLowerCase();
  return ghostLine(s, `${s.activeJobId}:idle`, [
    `${name}. catchy name. terrible evening.`,
    `still on ${name}. the paperwork is imaginary. the waiting isn't.`,
    `${name} isn't going to solve itself. i asked.`,
    `${name}. another case with more loose ends than budget.`,
  ]);
}
