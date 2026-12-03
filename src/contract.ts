// Shared contract between the engine (src/engine/*) and the UI (src/ui/*).
// Everything in this game is fictional and simulated. No real networks.

export type WindowId = 'terminal' | 'ai' | 'forum' | 'trace' | 'map' | 'debrief' | 'pcap';

export interface TermLine {
  text: string;
  kind: 'out' | 'in' | 'err' | 'sys' | 'ok' | 'warn';
}

export interface ChatMsg {
  from: 'you' | 'model' | 'sys';
  text: string;
  // commands the model "ran" for this reply, echoed into the terminal too
  ran?: string[];
  // one line, always visible under the commands: why it ran them
  why?: string;
  // mentor note: the real-world concept (learning), collapsed
  explain?: string;
}

export interface ForumPost {
  id: string;
  handle: string; // anonymous client handle
  title: string;
  body: string;
  payoutXmr: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  status: 'open' | 'taken' | 'done' | 'locked';
  minRep?: number; // unlocks when rep reaches this
  after?: string[]; // ...and only once these contracts are done (the finale waits for everything)
  teaser?: boolean; // shown locked, not playable yet
}

export interface MapNode {
  id: string;
  label: string;
  kind: 'you' | 'router' | 'device' | 'server' | 'tv' | 'camera';
  discovered: boolean;
  owned: boolean;
  links: string[];
}

export interface DebriefItem {
  topic: string; // e.g. "Recon", "Weak credentials", "Covering tracks"
  whatHappened: string;
  realWorld: string; // short Security+ style takeaway, defensive framing
  good: boolean;
}

export interface GameState {
  xmr: number;
  handle: string;
  activeJobId: string | null;
  jobPhase: 'idle' | 'briefed' | 'recon' | 'inside' | 'exfil' | 'clean' | 'paid' | 'burned';
  trace: number; // 0..100, 100 = burned
  traceRate: number; // per second while inside
  objectives: { id: string; text: string; done: boolean }[];
  terminal: TermLine[];
  chat: ChatMsg[];
  forum: ForumPost[];
  map: MapNode[];
  debrief: DebriefItem[] | null;
  flags: Record<string, boolean>;
  log: string[]; // target-side log lines the player can wipe
  rep: number; // reputation points; title derives from it
  upgrades: string[]; // black-market items owned (ids)
  achievements: string[]; // unlocked achievement ids
  gig: { cipher: string; plain: string; shift: number; hint: string; reward: number } | null; // active side gig puzzle
  gigsSolved: number;
  event: string | null; // current random event banner text
  ai: AiInfo; // simulated vs real-model ghost + usage counter
  ending: 'expose' | 'dark' | 'flip' | null; // finale choice (room + ending screen react to it)
  pcap: PcapView | null; // packet viewer ("sharkfin") state, synced to pop-outs and the den CRT
  ghost: GhostMemory; // ghost's long-term memory (past cases + how often you caught its slips)
  stats: PlayerStats; // Profile tab stats (jobs closed, burns, play time, commands, fastest runs), saved
  resets: number; // bumps on every new game (boot menu, ending card, terminal `reset`) so the den can replay the cold open; kept across load, never saved
}

/** Profile stats. Times are in played seconds (engine ticks), not wall clock. */
export interface PlayerStats {
  jobsClosed: number;
  burns: number;
  playT: number; // seconds played
  commands: number; // terminal commands the player typed (ghost-run ones don't count)
  verbs: Record<string, number>; // per first word, capped at 40 verbs
  fastest: Record<string, number>; // job id -> fastest clean run (closed without burning), seconds from taking it
}

/** What ghost remembers across contracts. Plain JSON, saved with the campaign. */
export interface GhostMemory {
  slips: number; // ghost's wrong-flag answers, all time
  caught: number; // ...that you made it re-check
  cases: { id: string; win: boolean; slips: number; caught: number }[];
}

export interface PcapPacket { n: number; time: string; src: string; dst: string; proto: string; info: string; stream: number; payload?: string; sport?: number; dport?: number; transport?: 'TCP' | 'UDP' }
export interface PcapView {
  file: string;
  host: string; // box the capture lives on
  packets: PcapPacket[];
  filter: string;
  selected: number | null; // frame number
  follow: number | null; // stream index being followed
  opened?: number; // bumps every time a capture is (re)opened, so the UI can bring the window up
}

export interface AiInfo {
  mode: 'sim' | 'real';
  configured: boolean | null; // null = not checked yet (dev server answers GET /api/ghost)
  model: string;
  tokens: number; // total tokens used this page session
  requests: number; // real-model requests this page session
  cap: number; // max requests per page session
  pending: boolean;
}

export interface ShopItem { id: string; name: string; price: number; blurb: string }
export const SHOP: ShopItem[] = [
  { id: 'relay', name: 'quiet relay', price: 0.3, blurb: 'trace builds 30% slower while you are inside a target.' },
  { id: 'cracker', name: 'faster cracker', price: 0.25, blurb: 'the crack command costs half the trace.' },
  { id: 'ghost2', name: 'ghost v2 weights', price: 0.6, blurb: "ghost stops making things up and gives sharper hints." },
  { id: 'scrubber', name: 'log scrubber', price: 0.15, blurb: 'cleanup works from any host you are logged into.' },
];

export interface Achievement { id: string; name: string; text: string }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', name: 'first contract', text: 'finish any contract.' },
  { id: 'clean', name: 'no fingerprints', text: 'finish with your log entries wiped.' },
  { id: 'solo', name: 'no ghost needed', text: 'finish a contract without asking ghost anything.' },
  { id: 'lied', name: 'trust issues', text: 'use a password ghost made up.' },
  { id: 'onfoot', name: 'on foot', text: 'find the password in person.' },
  { id: 'burned', name: 'burned', text: 'let the trace hit 100%.' },
  { id: 'codebreaker', name: 'codebreaker', text: 'solve 3 side-gig ciphers.' },
  { id: 'shopper', name: 'kitted out', text: 'buy something on the black market.' },
  { id: 'quiet', name: 'whisper', text: 'finish a contract under 20% trace.' },
];

export const TITLES: { min: number; title: string }[] = [
  { min: 0, title: 'script kiddie' },
  { min: 3, title: 'lurker' },
  { min: 6, title: 'operator' },
  { min: 10, title: 'ghost hand' },
  { min: 16, title: 'legend' },
];
export function titleFor(rep: number): string {
  let t = TITLES[0].title;
  for (const x of TITLES) if (rep >= x.min) t = x.title;
  return t;
}

// Actions the UI sends to the engine.
export type Action =
  | { type: 'term'; input: string }
  | { type: 'chat'; input: string }
  | { type: 'takeJob'; id: string }
  | { type: 'tick'; dt: number }
  | { type: 'onsite'; event: 'start' | 'foundNote' | 'busted' | 'leave' }
  | { type: 'buy'; id: string }
  | { type: 'garage'; event: 'start' | 'note' | 'spotted' | 'code' | 'leave'; value?: string }
  | { type: 'setGhostMode'; mode: 'sim' | 'real' }
  | { type: 'pcap'; op: 'filter' | 'select' | 'follow' | 'close'; value?: string | number | null }
  | { type: 'aiInfo'; configured: boolean; model?: string; cap?: number }
  | { type: 'chatUser'; input: string } // real-AI path: log the player's message, answer arrives later
  | { type: 'ghostAI'; say: string; why: string; commands: string[]; tokens: number; model?: string }
  | { type: 'ghostFallback'; input: string; reason: string }
  | { type: 'load'; save: SaveData }
  | { type: 'tutorial'; op: 'look' | 'skip' | 'on' }
  | { type: 'reset' };

/** Campaign progress kept in localStorage (see src/engine/save.ts). The contract in progress
 *  rides along in `job` (plain JSON) and resumes on load; a burned one goes back on the board. */
export interface SaveData {
  v: number;
  at: number; // ms timestamp
  xmr: number;
  rep: number;
  upgrades: string[];
  achievements: string[];
  gigsSolved: number;
  ending: GameState['ending'];
  forum: Record<string, ForumPost['status']>;
  flags: Record<string, boolean>; // only the long-lived ones (PERSIST_FLAGS)
  terminal: TermLine[];
  chat: ChatMsg[];
  job?: JobSave | null; // the contract in progress (absent in older saves)
  ghost?: GhostMemory; // absent in older saves
  stats?: PlayerStats; // absent in older saves
}

/** Mid-contract snapshot, plain JSON only. Hosts, case files and captures are rebuilt from the mission definitions. */
export interface JobSave {
  id: string;
  phase: GameState['jobPhase'];
  trace: number;
  objectives: GameState['objectives'];
  log: string[];
  flags: Record<string, boolean>;
  connected: string | null; // host id
  authed: string[];
  roots?: string[]; // host ids where you are root (absent in older saves)
  users?: Record<string, string>; // host id -> logged-in user
  found: string[];
  cwd: Record<string, string>;
  marks: Record<string, string>; // verdict cases: item id -> verdict
  bits: Record<string, boolean>; // per-job progress bits (scanned, readNotes, ...)
  nums: Record<string, number>; // per-job counters (triages, slips, ...)
  tvMsg: string | null;
  accused: string | null;
  garage: { notes: string[]; opened: boolean; spotted: number; wrong: number } | null;
}

export interface Engine {
  getState(): GameState;
  /** short text summary of the game state for the real-AI ghost prompt */
  aiContext?(): string;
  /** the contract in progress as plain JSON, or null between contracts (autosave writes it) */
  jobSnapshot?(): JobSave | null;
  dispatch(a: Action): void;
  subscribe(fn: (s: GameState) => void): () => void;
}
