// Shared contract between the engine (src/engine/*) and the UI (src/ui/*).
// Everything in this game is fictional and simulated. No real networks.

export type WindowId = 'terminal' | 'ai' | 'forum' | 'trace' | 'map' | 'debrief';

export interface TermLine {
  text: string;
  kind: 'out' | 'in' | 'err' | 'sys' | 'ok' | 'warn';
}

export interface ChatMsg {
  from: 'you' | 'model' | 'sys';
  text: string;
  // commands the model "ran" for this reply, echoed into the terminal too
  ran?: string[];
  // mentor note: what it ran and why (learning)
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
}

// Actions the UI sends to the engine.
export type Action =
  | { type: 'term'; input: string }
  | { type: 'chat'; input: string }
  | { type: 'takeJob'; id: string }
  | { type: 'tick'; dt: number }
  | { type: 'onsite'; event: 'start' | 'foundNote' | 'busted' | 'leave' }
  | { type: 'reset' };

export interface Engine {
  getState(): GameState;
  dispatch(a: Action): void;
  subscribe(fn: (s: GameState) => void): () => void;
}
