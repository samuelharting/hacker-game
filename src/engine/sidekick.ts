// "ghost", the in-game AI sidekick. Simulated with keyword intent matching.
// It turns plain requests into in-game puzzle commands, and it is a character:
// vague asks make it pick the wrong (loud) tool, and it will make things up.
import type { GameState } from '../contract';
import type { Internal } from './engine';
import { caseAside, trustAside } from './ghostMemory';
import { ghostLine, GREETINGS, hintLead } from './ghostLines';

export interface SidekickReply {
  text: string;
  run: string[];
  why?: string;
  explain?: string;
  trace?: number;
  fakePass?: boolean;
}

const has = (t: string, ...words: string[]) => words.some((x) => t.includes(x));

export function sidekickReply(raw: string, ctx: { state: GameState; w: Internal }): SidekickReply {
  const t = raw.toLowerCase();
  const { state: s, w } = ctx;
  const onSign = w.connected?.id === 'sign';
  const signAuthed = w.authed.has('sign');
  const quoted = raw.match(/["“](.+?)["”]/)?.[1];

  if (/^(hi|hey|hello|yo|hey ghost|hi ghost|hello ghost)[.!?\s]*$/.test(t.trim())) {
    return { text: ghostLine(s, 'greeting', GREETINGS), run: [] };
  }

  // side gigs + shop work any time
  if (has(t, 'gig', 'cipher', 'decode', 'dead drop')) {
    if (!s.gig) return { text: "grabbing a dead drop off the board. it's a caesar cipher: every letter slid the same number of places. try shifts till it reads like english.", run: ['gig'], explain: 'caesar ciphers only have 25 possible keys, so you can just try them all. that is why real crypto uses huge key spaces.' };
    return { text: `look at the hint: ${s.gig.hint}. run \`shift 1\`, \`shift 2\`... until it's english, then \`solve <the text>\`.`, run: [] };
  }
  if (has(t, 'shop', 'market', 'buy', 'upgrade')) {
    return { text: "here's the black market list. the quiet relay is the best first buy, trust me.", run: ['shop'] };
  }
  if (s.jobPhase === 'paid') return { text: "job's done. check the board for the next contract, do a side gig (`gig`), or hit the black market (`shop`).", run: [] };

  if (!s.activeJobId) {
    return { text: s.forum.some((p) => p.id === 'neon-gym' && p.status === 'open') ? 'no contract yet. open the board and take the neon gym job, it\'s an easy first one.' : 'no contract yet. check the board.', run: [] };
  }
  if (s.jobPhase === 'burned') return { text: "we're burned. type `retry` and let's do it quieter.", run: [] };
  if (w.mission) return investigationReply(t, s, w);
  if (w.garage) return garageReply(t, s, w);

  // hints
  if (has(t, 'help', 'what next', "what's next", 'whats next', 'hint', 'stuck', 'what now', 'what do i do')) {
    return { text: hint(s, w) + aside(s, w), run: [] };
  }

  // camera: ghost refuses, it's a trap
  if (has(t, 'camera', 'cam', 'nvr', 'recorder')) {
    return {
      text: "nope. that recorder reports to an outside security company. touching it lights us up. stay off it.",
      run: [],
      explain: 'monitored devices send alerts somewhere else. defenders love them for exactly this reason.',
    };
  }

  // leave
  if (has(t, 'disconnect', 'leave', 'get out', 'bail', 'log off', 'logout', 'exit')) {
    const warn = !w.logsWiped && s.log.length ? " heads up, our entries are still in the signage logs." : '';
    return { text: `closing the session.${warn}`, run: ['disconnect'] };
  }

  // logs
  if (has(t, 'logs', 'the log', 'track', 'wipe', 'clean', 'cover') && !has(t, 'login', 'log in')) {
    if (!signAuthed) return { text: "the logs that matter are on signage-ctl and we're not in there yet.", run: [] };
    const run = onSign ? ['logs', 'cleanup'] : ['connect signage-ctl', 'logs', 'cleanup'];
    return {
      text: 'wiped our lines from the signage box.',
      run,
      explain: 'logs are how defenders reconstruct what happened. real orgs ship logs to a separate server so an intruder can\'t erase them.',
    };
  }

  // tvs
  if (has(t, 'tv', 'screen', 'display', 'message', 'sign')) {
    if (signAuthed && !has(t, 'crack', 'brute', 'password', 'login', 'log in')) {
      const msg = quoted ?? 'LARRY CANCELLED IN MARCH. STOP BILLING LARRY.';
      const run = onSign ? [] : ['connect signage-ctl'];
      run.push('tv list', `tv set "${msg}"`);
      return {
        text: quoted ? 'done. both screens.' : "you didn't give me a message so i went with larry's vibe. both screens.",
        run,
        explain: 'signage boxes are often set up once and forgotten: default-ish passwords, no updates, reachable from guest wifi.',
      };
    }
    if (has(t, 'crack', 'brute', 'force')) {
      return {
        text: 'brute forcing signage-ctl. this is going to be loud.',
        run: ['crack signage-ctl'],
        explain: 'brute force = trying thousands of passwords. it works on weak logins, but failed-login alerts and lockouts catch it fast.',
      };
    }
    if (w.readNotes) {
      return {
        text: 'using the login from the front desk notes.',
        run: [...(onSign ? [] : ['connect signage-ctl']), 'login signage Pump1tUp!'],
        explain: 'plain-text passwords in a shared file are a gift. this is why staff use a password manager.',
      };
    }
    if (!w.scanned) return { text: "we don't even know where the signage box is yet. let me scan first.", run: ['scan'] };
    return {
      text: "signage-ctl wants a login and we don't have one. we can brute force it (loud) or look for creds somewhere quieter. your call.",
      run: [],
    };
  }

  // asking for a password directly: ghost makes one up if it doesn't know
  if (has(t, 'password', 'creds', 'credential', 'login', 'log in')) {
    if (has(t, 'find', 'look', 'search', 'files', 'desk', 'share', 'notes')) {
      return lookForCreds(w);
    }
    if (w.readNotes) {
      return { text: 'signage-ctl is user `signage`, pass `Pump1tUp!`. it was in notes.txt on the front desk pc.', run: [] };
    }
    if (s.upgrades.includes('ghost2')) {
      return { text: "honestly? i don't know it yet, and i'm not going to guess. check the front desk pc's share, staff love writing passwords down.", run: [] };
    }
    return {
      text: "pretty sure it's `admin` / `admin123`. that's what these signage boxes ship with.",
      run: [],
      fakePass: true,
    };
  }

  // look around / files
  if (has(t, 'front desk', 'frontdesk', 'desk', 'files', 'share', 'notes', 'look around', 'snoop')) {
    return lookForCreds(w);
  }

  // recon
  if (has(t, 'scan', 'recon', 'map', "what's on", 'whats on', 'network', 'devices', 'hosts')) {
    return {
      text: onSign ? 'scanning from inside the signage box.' : 'scanning their guest network.',
      run: ['scan'],
      explain: 'recon first. you can\'t attack what you haven\'t found, and defenders do the same scan to know what they own.',
    };
  }

  // vague "hack it"
  if (has(t, 'hack', 'get in', 'break in', 'way in', 'do it', 'pwn', 'own it')) {
    if (!w.scanned) {
      return { text: "in where? i don't know what's there yet. scanning first.", run: ['scan'] };
    }
    if (w.readNotes) {
      return {
        text: 'going for signage-ctl with the creds we found.',
        run: [...(onSign ? [] : ['connect signage-ctl']), 'login signage Pump1tUp!'],
      };
    }
    return {
      text: "you said get in, didn't say where. i went at the gateway admin panel. ...that tripped a lockout. my bad.",
      run: ['crack neon-gw'],
      explain: 'vague asks = the AI guesses. it hit the most obvious target, which is also the most watched one. tell it what and where.',
    };
  }

  return { text: "not sure what you want. tell me what to do and where, like 'scan the network' or 'check the front desk files'.", run: [] };
}

function lookForCreds(w: Internal): SidekickReply {
  if (!w.scanned) return { text: "don't know what's on the network yet. scanning first.", run: ['scan'] };
  const run = w.connected?.id === 'desk' ? [] : ['connect frontdesk-pc'];
  run.push('ls', 'cat notes.txt');
  return {
    text: 'front desk share is wide open. found a notes file with the signage login in it. lol.',
    run,
    explain: 'open file shares + passwords in text files = the most common way in. no hacking needed, just reading.',
  };
}

export function hint(s: GameState, w: Internal): string {
  if (!w.scanned) return "scan the network first. type `scan` or tell me to.";
  if (!w.authed.has('sign')) {
    if (w.readNotes) return 'you have the signage login from notes.txt. `ssh signage@10.0.7.40` and type it at the prompt.';
    return "the signage box needs a login. quiet way: curl the front desk share's notes.txt. loud way: hydra the login.";
  }
  if (!s.flags.tvsHacked) return 'you\'re in signage-ctl. the admin API is the door: curl -u signage:Pump1tUp! -d "msg=..." http://10.0.7.40:8080/api/playlist.';
  if (!w.roots.has('sign')) return 'TVs are done. escalate: there is a factory admin/admin account, `sudo -i`, then cat /root/flag.txt.';
  if (!s.flags.flagCaptured) return 'you are root. grab the flag: `cat /root/flag.txt`.';
  if (!w.logsWiped) return 'flag in hand. wipe the logs as root (`cleanup`) before we leave.';
  return 'all clean. `disconnect` and get paid.';
}

const WHY: Record<string, string> = {
  scan: "map what's out there before touching anything.",
  nmap: "map what's out there before touching anything.",
  connect: 'need a session on that box first.',
  login: 'used creds we actually found: quiet, one login, no failures.',
  crack: 'no creds, so brute force. it works, but every attempt gets logged.',
  ls: 'look at what files are lying around first.',
  cat: 'staff leave passwords in text files. reading is quieter than cracking.',
  tv: 'the signage box drives both screens, so one command hits both.',
  logs: 'check what the box recorded about us.',
  cleanup: "wipe our lines so nobody can rebuild the session later.",
  disconnect: 'leave before the trace fills.',
  gig: 'small cipher job, quick XMR while we wait.',
  shop: 'see what we can afford.',
};
/** One-line why for a list of commands ghost ran (the most meaningful verb wins). */
export function whyFor(run: string[]): string {
  for (const verb of ['crack', 'tv', 'cleanup', 'login', 'cat', 'scan', 'nmap', 'disconnect', 'gig', 'shop', 'connect', 'ls', 'logs']) {
    if (run.some((c) => c.split(/\s+/)[0] === verb)) return WHY[verb];
  }
  return 'quickest way to get the answer.';
}

/** ghost during an investigation (toolkit triage is handled by copilot.ts before this). */
function investigationReply(t: string, s: GameState, w: Internal): SidekickReply {
  const m = w.mission!;
  if (s.flags.chooseEnding) return { text: "it's your call now. type `expose`, `go dark` or `flip`. expose clears your name in public. go dark wipes everything. flip means working for the task force. no take-backs.", run: [] };
  if (has(t, 'accuse', 'who did', 'culprit', 'who is it', "who's behind", 'name them', 'who was it')) {
    return { text: `i can point at data, you make the call. when the evidence holds up: \`accuse <name>\`. suspects: ${m.suspects.join(', ')}. we have ${w.found.size}/${m.clues.length} clues.`, run: [] };
  }
  if (has(t, 'evidence', 'notes', 'what do we have', 'what have we', 'so far', 'recap')) {
    return { text: 'here is the case board.', run: ['evidence'], why: 'see what we have before we dig more.' };
  }
  if (has(t, 'help', 'hint', 'stuck', 'what next', "what's next", 'whats next', 'what now', 'what do i do')) return { text: hintLead(s) + m.hint(w.found) + aside(s, w), run: [] };
  if (has(t, 'scan', 'recon', 'map', 'hosts', 'network')) return { text: 'scanning their side.', run: ['scan -sV'], why: "map what's there and what it runs before touching anything.", explain: 'version scans tell you which software (and which bugs) you are dealing with. defenders run the same scan to keep an inventory.' };
  if (has(t, 'case file', 'brief', 'files', 'look around', 'what did they send', 'cases')) {
    return { text: 'listing what the client sent us.', run: [`ls -la cases/${m.id}`], why: 'start with what the client handed over.' };
  }
  if (has(t, 'disconnect', 'leave', 'get out', 'bail', 'log off')) return { text: 'closing the session.', run: ['disconnect'] };
  return { text: `point me at something: "find the weird rows in <file>", "check the capture for creds", "decode the base64 in <file>". or ask for a hint.`, run: [] };
}

/** On-foot garage job: no network, ghost is just a voice in your ear. */
function garageReply(t: string, s: GameState, w: Internal): SidekickReply {
  const g = w.garage!;
  const n = g.notes.size;
  if (has(t, 'scan', 'connect', 'network', 'hack')) return { text: 'no network on this one. it is a walk-in. press `g` in the room to drive over.', run: [] };
  if (has(t, 'code', 'keypad', 'digit', 'number', 'combination')) {
    if (g.opened) return { text: 'cage is already open. get to the stairwell.', run: [] };
    if (n < 3) return { text: `i only have ${n}/3 notes. each one alone fits too many codes. find the rest: a pillar on the cage side, a car on the back row, the pay booth.`, run: ['notes'] };
    return { text: 'line them up: first digit is the level. second is double the first. last is 9. then the "add up to 20" rule leaves exactly one number for the third slot. all four different.', run: ['notes'], explain: 'one hint is harmless. three hints together give the whole code. that is why codes never get written down, not even in pieces.' };
  }
  if (has(t, 'guard', 'dale', 'flashlight', 'caught', 'spotted', 'sneak')) return { text: 'dale walks a loop around the middle aisle and stops at the corners to sweep his light. stay behind pillars and cars, hold shift to sneak. he can hear you running right behind him.', run: [] };
  if (has(t, 'help', 'hint', 'stuck', 'what next', "what's next", 'whats next', 'what now', 'what do i do')) {
    if (!s.flags.onsite && !g.opened) return { text: n ? `you have ${n}/3 notes. press \`g\` in the room to go back in.` : 'press `g` in the room to drive to halfmoon parking. read every note you find.', run: [] };
    if (n < 3) return { text: `${n}/3 notes. try the pillars near the cage, the cars along the back wall, and the pay booth. time your moves to dale's loop.`, run: [] };
    if (!g.opened) return { text: 'all three notes. work the code out (ask me about the code if you want the steps), then the keypad by the cage door.', run: [] };
    return { text: 'cage open. stairwell, back where you came in. E at the door.', run: [] };
  }
  return { text: "i'm just in your ear on this one. ask me about the code, the guard, or for a hint.", run: [] };
}

/** the trust aside rides on the first hint of a job only, so it doesn't nag */
function aside(s: GameState, w: Internal): string {
  if (w.asideSaid) return '';
  const a = trustAside(s.ghost) || (s.activeJobId ? caseAside(s.ghost, s.activeJobId) : '');
  if (a) w.asideSaid = true;
  return a;
}
