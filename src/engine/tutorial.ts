// First-run tutorial for the gym job. Ghost walks you through it with one gentle
// prompt at a time. The step is derived from game state (objectives + flags), so
// any route to the creds (notes, capture, on-site, crack) moves it along.
import type { GameState } from '../contract';

export type TutorialStepId = 'look' | 'take' | 'scan' | 'read' | 'login' | 'tv' | 'root' | 'cleanup' | 'out';
export interface TutorialStep {
  id: TutorialStepId;
  n: number; // 1-based
  of: number;
  text: string;
  hint: string; // what to type / click
}

const STEPS: Record<TutorialStepId, { text: string; hint: string }> = {
  look: { text: 'first, look around. the right monitor is the contract board.', hint: 'click it, or press → and enter' },
  take: { text: "one easy job is up: neon gym. open it and take the contract.", hint: 'press "take contract" on the board' },
  scan: { text: "we're on their guest wifi. let's see what's on the network.", hint: 'type `scan` in the terminal, or ask me "scan the network"' },
  read: { text: 'the front desk box runs a public file share. people leave notes on these.', hint: '`curl -s http://10.0.7.12/Public/notes.txt`' },
  login: { text: 'that note has a login. ssh into the signage box with it.', hint: '`ssh signage@signage-ctl`, then type the password' },
  tv: { text: "you're in. the TVs are driven by the admin API on port 8080.", hint: '`curl -s -u signage:Pump1tUp! -d "msg=your message" http://10.0.7.40:8080/api/playlist`' },
  root: { text: 'a factory admin/admin account is still enabled. that is your root, and the flag is in /root.', hint: '`ssh admin@signage-ctl`, pass `admin`, `sudo -i`, `cat /root/flag.txt`' },
  cleanup: { text: 'as root, wipe the auth and signage logs so your session disappears.', hint: '`logs` to see them, then `cleanup`' },
  out: { text: 'all done. close the session and get paid.', hint: '`disconnect`' },
};
const ORDER: TutorialStepId[] = ['look', 'take', 'scan', 'read', 'login', 'tv', 'root', 'cleanup', 'out'];

/** The current prompt, or null when the tutorial is off, finished, or not relevant. */
export function tutorialStep(s: GameState): TutorialStep | null {
  if (s.flags.tutSkipped || s.flags.tutDone) return null;
  const gym = s.forum.find((p) => p.id === 'neon-gym');
  if (!gym || gym.status === 'done') return null;
  const onGym = s.activeJobId === 'neon-gym' && s.jobPhase !== 'paid';
  if (s.activeJobId && !onGym) return null;
  if (s.jobPhase === 'burned') return null; // the burn screen says `retry`
  const done = (id: string) => s.objectives.find((o) => o.id === id)?.done ?? false;
  let id: TutorialStepId;
  if (!onGym) id = s.flags.tutLooked ? 'take' : 'look';
  else if (!done('recon')) id = 'scan';
  else if (!s.flags.foundCreds && !done('creds')) id = 'read';
  else if (!done('creds')) id = 'login';
  else if (!done('tv')) id = 'tv';
  else if (!done('root')) id = 'root';
  else if (!done('clean')) id = 'cleanup';
  else id = 'out';
  return { id, n: ORDER.indexOf(id) + 1, of: ORDER.length, ...STEPS[id] };
}
