// Game engine. All state is fictional story data; commands are puzzle verbs
// that only change this in-memory state.
import type { Action, ChatMsg, DebriefItem, Engine, ForumPost, GameState, JobSave, MapNode, TermLine } from '../contract';
import { ACHIEVEMENTS, SHOP, titleFor } from '../contract';
import { newGig, caesar } from './gigs';
import { neonGymHosts, relayFs, type Host } from './world';
import { runPipeline, tokenize, SHELL_COMMANDS, type ShellCtx, type VFS } from './shell';
import { md5 } from './shell';
import { runCurl, runGobuster, runHydra, runSqlmap, sshTarget, sshCheck, EXPLOITS, type NetCtx, type NetSession, type HttpState, newHttpState, newNetSession } from './net';
import { parseScanArgs, scanReport } from './scanner';
import { filterPackets, followStream } from './pcap';
import { neonGuestCapture, pcapNode } from './captures';
import { resolve, type Packet } from './shell';
import { INVESTIGATIONS } from './missions';
import { applySave } from './save';
import { countCommand, freshStats, recordRun } from './stats';
import { helpFor } from './help';
import { freshMemory, memoryContext, memoryIntro } from './ghostMemory';
import { correctionLead, ghostText, idleBanter } from './ghostLines';
import type { ClueEvent, Investigation } from './missions/types';
import { ENDINGS, parseEnding, type Ending } from './missions/whoSetYouUp';
import { GARAGE_ID, GARAGE_NOTES, GARAGE_PAYOUT, GARAGE_REP, GARAGE_SPOT_TRACE, GARAGE_WRONG_TRACE, checkCode, garageDebrief, garagePost } from './missions/garage';

/** Verbs the real-model ghost may run. Every pipe stage is checked. No reset/buy/tv/cleanup/accuse. */
export const AI_VERBS = [...SHELL_COMMANDS, 'scan', 'nmap', 'connect', 'login', 'disconnect', 'logs', 'status', 'curl', 'wget', 'ssh', 'hydra', 'gobuster', 'sqlmap', 'sudo', 'id', 'uname', 'ps', 'md5sum'];
export function aiAllowed(line: string): boolean {
  const stages = tokenize(line);
  if (!stages.length || stages.length > 6) return false;
  if (stages.some((st) => !AI_VERBS.includes(st[0]))) return false;
  if (stages.length > 1 && stages.some((st) => !SHELL_COMMANDS.has(st[0]))) return false;
  if (stages[0][0] === 'crack' && stages[0].length < 3) return false; // hash cracker only, never the loud host brute force
  return true;
}
import { hint as gymHint, sidekickReply, whyFor, type SidekickReply } from './sidekick';
import { copilotReply, type CopilotReply } from './copilot';

const JOB_ID = 'neon-gym';
const PAYOUT = 0.35;
export const INSIDE_RATE = 0.21; // trace per second while connected (first job + tutorial: ~25 s per command still gets out)
const STUCK_FIRST_JOB = 45; // seconds with no progress before ghost offers a hint (first job)
const STUCK_AFTER = 75; // ...on later jobs

export interface Internal {
  hosts: Host[];
  connected: Host | null;
  authed: Set<string>; // host ids you have a session on
  scanned: boolean;
  scannedSignage: boolean;
  readNotes: boolean;
  sniffed: boolean; // got creds from a capture
  foundOnsite: boolean;
  usedCrack: boolean;
  touchedCam: boolean;
  trustedFakePass: boolean;
  tvMsg: string | null;
  logsWiped: boolean;
  cmdsInside: number;
  askedGhost: boolean;
  eventCd: number; // seconds until the next random event can fire
  eventLeft: number; // seconds the current event lasts
  traceMul: number;
  triages: number; // copilot triage asks this job (drives when ghost gets sloppy)
  lastSlip: CopilotReply | null;
  ghostSlips: number;
  caughtSlips: number;
  mission: Investigation | null; // null = the neon gym job
  found: Set<string>; // investigation clues found
  accused: string | null;
  relay: VFS; // your own box
  cwd: Record<string, string>; // per host id ('relay' = your box)
  fsCache: Record<string, VFS>; // built lazily per host
  garage: { notes: Set<string>; opened: boolean; spotted: number; wrong: number } | null; // on-site garage job
  marks: Record<string, string>; // verdict cases (item id -> verdict)
  progressKey: string; // objectives done + evidence found, for the stuck nudge
  stuckT: number;
  nudged: boolean;
  asideSaid: boolean; // ghost's trust aside already said on this job
  runT: number; // played seconds since taking this job (saved with it, for fastest runs)
  // real-semantics network state
  net: NetSession; // cookie jars + pending password prompt
  httpState: Record<string, HttpState>; // per host app state (sessions, playlist vars)
  users: Record<string, string>; // host id -> logged-in user
  roots: Set<string>; // host ids where you are root
}

function freshState(): GameState {
  return {
    xmr: 0.012,
    handle: 'n0body',
    activeJobId: null,
    jobPhase: 'idle',
    trace: 0,
    traceRate: 0,
    objectives: [],
    terminal: [
      { kind: 'sys', text: 'undercity relay :: encrypted session up' },
      { kind: 'sys', text: 'type `help` for commands, or ask ghost in the sidekick window.' },
    ],
    chat: [
      {
        from: 'model',
        text: "hey. i'm ghost. tell me what you want in plain words and i'll run the tools. check the board, there's an easy one up.",
      },
    ],
    forum: [
      {
        id: JOB_ID,
        handle: 'leglday_larry',
        title: 'neon gym // make the lobby TVs say something funny',
        body: [
          "my old gym kept charging me 6 months after i cancelled. i don't want anything stolen.",
          'i just want their lobby + cardio TVs to show a message for the 6pm crowd.',
          "i'm in their parking lot on the guest wifi right now. relay's patched you through.",
          'in and out. no mess. 0.35 XMR.',
        ].join('\n'),
        payoutXmr: PAYOUT,
        difficulty: 1,
        status: 'open',
      },
      ...INVESTIGATIONS.filter((m) => !m.endings && !m.ngPlus).map((m) => ({ id: m.id, ...m.post, status: 'locked' as const })),
      { id: GARAGE_ID, ...garagePost, status: 'locked' as const },
      ...INVESTIGATIONS.filter((m) => m.endings).map((m) => ({ id: m.id, ...m.post, status: 'locked' as const })),
    ],
    map: [{ id: 'you', label: 'you (parking lot)', kind: 'you', discovered: true, owned: true, links: [] }],
    debrief: null,
    flags: {},
    log: [],
    rep: 0,
    upgrades: [],
    achievements: [],
    gig: null,
    gigsSolved: 0,
    event: null,
    pcap: null,
    ending: null,
    ai: { mode: 'sim', configured: null, model: 'deepseek/deepseek-chat', tokens: 0, requests: 0, cap: 30, pending: false },
    ghost: freshMemory(),
    stats: freshStats(),
    resets: 0,
  };
}

function freshInternal(hosts: Host[] = neonGymHosts()): Internal {
  return {
    hosts,
    mission: null,
    found: new Set(),
    accused: null,
    connected: null,
    authed: new Set(),
    scanned: false,
    scannedSignage: false,
    readNotes: false,
    sniffed: false,
    foundOnsite: false,
    usedCrack: false,
    touchedCam: false,
    trustedFakePass: false,
    tvMsg: null,
    logsWiped: false,
    cmdsInside: 0,
    askedGhost: false,
    eventCd: 30,
    eventLeft: 0,
    traceMul: 1,
    triages: 0,
    lastSlip: null,
    ghostSlips: 0,
    caughtSlips: 0,
    relay: relayFs(),
    cwd: {},
    fsCache: {},
    garage: null,
    marks: {},
    progressKey: '',
    stuckT: 0,
    nudged: false,
    asideSaid: false,
    runT: 0,
    net: newNetSession(),
    httpState: {},
    users: {},
    roots: new Set(),
  };
}

/** A host's fake filesystem: its `files` under its home dir, plus any extra `fs` entries. */
export function hostHome(h: Host): string {
  return h.home ?? (h.user ? `/home/${h.user}` : '/srv');
}
function buildFs(h: Host): VFS {
  const fs: VFS = {};
  const home = hostHome(h);
  for (const f of h.files) fs[`${home}/${f.name}`] = { content: f.body, owner: h.user ?? 'root' };
  if (h.accounts?.length) {
    fs['/etc/passwd'] = { content: h.accounts.map((a) => `${a.user}:x:${1000 + h.accounts!.indexOf(a)}:${1000 + h.accounts!.indexOf(a)}::${a.home}:/bin/bash`).join('\n'), perms: '-rw-r--r--', owner: 'root' };
    fs['/etc/sudoers.d/90-agents'] = { content: h.accounts.filter((a) => a.sudo).map((a) => `${a.user} ALL=(ALL) ${a.sudo === 'all' ? 'ALL' : (a.sudo ?? []).join(', ')}`).join('\n'), perms: '-r--r-----', owner: 'root' };
  }
  if (h.flag) fs['/root/flag.txt'] = { content: h.flag, perms: '-r--------', owner: 'root' };
  return { ...fs, ...(h.fs ?? {}) };
}

export function createEngine(): Engine & { _internal(): Internal; jobSnapshot(): JobSave | null } {
  let s = freshState();
  let w = freshInternal();
  const subs = new Set<(st: GameState) => void>();
  let webcamTimer = 0;
  let savedNg: Record<string, ForumPost['status']> = {}; // new game+ statuses from a save, applied by unlockPosts

  const emit = () => {
    for (const fn of subs) fn(s);
  };

  // ---- helpers -------------------------------------------------------
  let capture: string[] | null = null; // collects output while a mission command runs (clue matching)
  let captureOk = true;
  const out = (text: string, kind: TermLine['kind'] = 'out') => {
    capture?.push(text);
    if (capture && kind === 'err') captureOk = false;
    s.terminal = [...s.terminal, ...text.split('\n').map((t) => ({ text: t, kind }))].slice(-400);
  };
  const say = (m: ChatMsg) => {
    s.chat = [...s.chat, m].slice(-200);
  };
  const addTrace = (n: number) => {
    if (s.jobPhase === 'burned' || s.jobPhase === 'paid') return;
    s.trace = Math.min(100, s.trace + n);
  };
  const has = (id: string) => s.upgrades.includes(id);
  const unlock = (id: string) => {
    if (s.achievements.includes(id)) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    s.achievements = [...s.achievements, id];
    out(`[achievement unlocked] ${a.name}: ${a.text}`, 'ok');
  };
  const insideRate = () => (w.mission?.traceInside ?? INSIDE_RATE) * (has('relay') ? 0.7 : 1);
  const objective = (id: string, done = true) => {
    s.objectives = s.objectives.map((o) => (o.id === id ? { ...o, done } : o));
  };
  const hostBy = (q: string): Host | undefined => {
    const k = q.trim().toLowerCase();
    return w.hosts.find((h) => h.ip === k || h.name === k || h.id === k);
  };
  const visible = (h: Host) =>
    !h.hiddenUntil || (h.hiddenUntil === 'scan' && w.scanned) || (h.hiddenUntil === 'signage' && w.scannedSignage);

  const syncMap = () => {
    if (w.mission) {
      const nodes: MapNode[] = [{ id: 'you', label: 'you (relay)', kind: 'you', discovered: true, owned: true, links: [] }];
      for (const h of w.hosts) {
        if (!visible(h)) continue;
        nodes.push({ id: h.id, label: `${h.name} ${h.ip}`, kind: h.kind, discovered: true, owned: w.authed.has(h.id) || (h.access === 'open' && w.connected?.id === h.id), links: ['you'] });
      }
      s.map = nodes;
      return;
    }
    const nodes: MapNode[] = [
      { id: 'you', label: 'you (parking lot)', kind: 'you', discovered: true, owned: true, links: s.activeJobId ? ['gw'] : [] },
    ];
    if (s.activeJobId) {
      for (const h of w.hosts) {
        if (h.id !== 'gw' && !visible(h)) continue;
        const owned =
          w.authed.has(h.id) || (h.kind === 'tv' && !!w.tvMsg) || (h.id === 'desk' && w.connected?.id === 'desk');
        nodes.push({
          id: h.id,
          label: `${h.name} ${h.ip}`,
          kind: h.kind,
          discovered: true,
          owned,
          links: h.id === 'gw' ? [] : h.kind === 'tv' ? ['sign'] : ['gw'],
        });
      }
    }
    s.map = nodes;
  };

  const writeLog = (line: string) => {
    s.log = [...s.log, `${new Date().toISOString().slice(11, 19)} ${line}`].slice(-50);
    w.logsWiped = false;
    objective('clean', false);
  };

  // ---- job lifecycle -------------------------------------------------
  function takeJob(id: string) {
    const post = s.forum.find((p) => p.id === id);
    if (!post || post.status !== 'open') return;
    if (s.activeJobId && s.jobPhase !== 'paid' && s.jobPhase !== 'burned') return;
    // walking away from a burned contract puts it back on the board for later
    if (s.jobPhase === 'burned' && s.activeJobId && s.activeJobId !== id) s.forum = s.forum.map((p) => (p.id === s.activeJobId ? { ...p, status: 'open' } : p));
    const def = INVESTIGATIONS.find((m) => m.id === id) ?? null;
    // fresh per-job state; your relay box keeps its files between jobs
    const relay = w.relay;
    w = freshInternal(def ? def.hosts() : id === GARAGE_ID ? [] : neonGymHosts());
    w.relay = relay;
    w.mission = def;
    s.trace = 0;
    s.traceRate = 0;
    s.debrief = null;
    s.log = [];
    s.event = null;
    s.pcap = null;
    s.flags = { ...s.flags, foundCreds: false, onsiteBusted: false, tvsHacked: false, caseBlown: false, garageOpen: false, onsite: false, chooseEnding: false, note_pillar: false, note_windshield: false, note_booth: false, ghostLied: false };
    s.forum = s.forum.map((p) => (p.id === id ? { ...p, status: 'taken' } : p));
    s.activeJobId = id;
    s.jobPhase = 'briefed';
    if (def) takeInvestigation(def, post.title);
    else if (id === GARAGE_ID) takeGarage(post.title);
    else takeGym(id, post.title);
    // ghost brings up an old case if it helps with this one
    const memo = memoryIntro(s.ghost, id);
    if (memo) say({ from: 'model', text: memo });
  }

  function takeGym(id: string, title: string) {
    s.objectives = [
      { id: 'recon', text: 'map the guest network', done: false },
      { id: 'creds', text: 'get into the signage controller', done: false },
      { id: 'tv', text: 'put a message on the TVs', done: false },
      { id: 'root', text: 'escalate to root and grab the flag', done: false },
      { id: 'clean', text: 'wipe your entries from the logs', done: false },
      { id: 'out', text: 'disconnect clean', done: false },
    ];
    out(`[contract accepted] ${title}`, 'ok');
    out('you\'re on NeonGuest from the parking lot. gateway is 10.0.7.1. start with `scan` (or `nmap -sV 10.0.7.0/24`).', 'sys');
    out('this is a real chain now: recon, foothold, web admin, root, exfil. trace climbs the whole time.', 'sys');
    say({ from: 'model', text: "easy money, real tradecraft. map the network, find the open share, and let's see what the staff left lying around." });
    if (id === JOB_ID) {
      w.relay['/home/n0body/captures/neonguest-lot.pcap'] = pcapNode(neonGuestCapture());
      out('your relay has been sniffing NeonGuest since you parked: ~/captures/neonguest-lot.pcap  (try `pcap read captures/neonguest-lot.pcap`)', 'sys');
    }
    syncMap();
  }

  function takeGarage(title: string) {
    w.garage = { notes: new Set(), opened: false, spotted: 0, wrong: 0 };
    s.objectives = [
      { id: 'notes', text: 'find the 3 notes about the cage code', done: false },
      { id: 'cage', text: 'open the staff cage keypad on level 3', done: false },
      { id: 'out', text: 'get back to the stairwell', done: false },
    ];
    out(`[contract accepted] ${title}`, 'ok');
    out('on-site job. press `g` in the room to drive to halfmoon parking. trace here = how suspicious dale the guard is.', 'sys');
    out('stay out of his flashlight. people who write codes down usually write them down more than once.', 'sys');
    say({ from: 'model', text: "no network on this one, i'm just in your earpiece. read every note you find, the code is in the pieces. type `notes` to see what you've got." });
    syncMap();
  }

  function garageEvent(event: 'start' | 'note' | 'spotted' | 'code' | 'leave', value?: string) {
    const g = w.garage;
    if (!g || s.activeJobId !== GARAGE_ID || s.jobPhase === 'paid' || s.jobPhase === 'burned') return;
    if (event === 'start') {
      s.jobPhase = 'inside';
      s.flags = { ...s.flags, onsite: true };
      out('[on site] 1:40 AM. halfmoon parking, level 3. sodium lights, one guard, one flashlight.', 'sys');
    } else if (event === 'note') {
      const n = GARAGE_NOTES.find((x) => x.id === value);
      if (!n || g.notes.has(n.id)) return;
      g.notes.add(n.id);
      s.flags = { ...s.flags, [`note_${n.id}`]: true }; // the 3D scene restores read notes from these
      out(`[note ${g.notes.size}/3] ${n.where}: "${n.text}"`, 'ok');
      if (g.notes.size === 3) {
        objective('notes');
        say({ from: 'model', text: 'that is all three. put the rules together and only one code fits. work out the last missing digit.' });
      }
    } else if (event === 'spotted') {
      g.spotted++;
      addTrace(GARAGE_SPOT_TRACE);
      out(`[on site] dale's flashlight hit you. "hello? who's there?" (suspicion +${GARAGE_SPOT_TRACE})`, 'err');
    } else if (event === 'code') {
      if (g.opened) return;
      const r = checkCode(value ?? '');
      if (r === 'invalid') return out('[keypad] it wants 4 digits.', 'warn');
      if (r === 'wrong') {
        g.wrong++;
        addTrace(GARAGE_WRONG_TRACE);
        out(`[keypad] ${value}: BEEP BEEP. wrong code. that was loud. (suspicion +${GARAGE_WRONG_TRACE})`, 'err');
        return;
      }
      g.opened = true;
      objective('cage');
      s.flags = { ...s.flags, garageOpen: true };
      out(`[keypad] ${value}: green light. the cage door clicks open. photo taken for lena. now get to the stairwell.`, 'ok');
    } else if (event === 'leave') {
      s.flags = { ...s.flags, onsite: false };
      if (g.opened) {
        objective('out');
        out('[on site] down the stairwell and out. dale is still doing his loop.', 'sys');
        out('late_night_lena: you got into the cage?? with dale on shift?', 'ok');
        out('late_night_lena: ok. new codes, no notes, and dale gets a second route. thank you (i think).', 'ok');
        return finishJob();
      }
      s.jobPhase = 'briefed';
      out('[on site] you slip back out. the cage is still shut. press `g` in the room to go back in.', 'sys');
    }
  }


  function takeInvestigation(def: Investigation, title: string) {
    s.objectives = [...def.objectives.map((o) => ({ ...o, done: false })), { id: 'accuse', text: 'name the culprit (`accuse <name>`)', done: false }];
    out(`[contract accepted] ${title}`, 'ok');
    for (const l of def.intro) out(l, 'sys');
    w.relay = { ...w.relay, ...def.caseFiles() };
    say({ from: 'model', text: def.ghostIntro });
    syncMap();
  }

  /** Every command (and viewer click) during an investigation is checked against the clue list. */
  function checkClues(e: ClueEvent) {
    const m = w.mission;
    if (!m || !e.ok || s.jobPhase === 'paid' || s.jobPhase === 'burned') return;
    for (const c of m.clues) {
      if (w.found.has(c.id) || !c.match(e)) continue;
      w.found.add(c.id);
      out(`[evidence] ${c.note}`, 'ok');
      objective(c.id);
    }
  }

  function doEvidence() {
    const m = w.mission;
    const g = w.garage;
    if (g) return out(['notes about the cage code:', ...GARAGE_NOTES.map((n) => `  [${g.notes.has(n.id) ? 'x' : ' '}] ${g.notes.has(n.id) ? `${n.where}: "${n.text}"` : '???'}`), g.opened ? 'cage: OPEN' : 'cage: shut'].join('\n'), 'sys');
    if (!m) return out('no investigation running.', 'warn');
    out([`case notes: ${m.post.title}`, ...m.clues.map((c) => `  [${w.found.has(c.id) ? 'x' : ' '}] ${w.found.has(c.id) ? c.note : '???'}`), `suspects: ${m.suspects.join(', ')}`, w.found.size ? '' : 'nothing yet. dig.'].filter(Boolean).join('\n'), 'sys');
  }

  function doAccuse(name: string) {
    const m = w.mission;
    if (!m) return out('accuse: nobody to accuse on this job.', 'warn');
    if (s.jobPhase === 'paid' || s.jobPhase === 'burned') return out('this case is closed.', 'warn');
    if (s.flags.chooseEnding) return out('you already named him. now choose: `expose`, `go dark` or `flip`.', 'warn');
    const who = name.trim().toLowerCase().replace(/^@/, '');
    if (!who) return out(`usage: accuse <name>   suspects: ${m.suspects.join(', ')}`, 'err');
    if (!m.suspects.includes(who)) return out(`accuse: "${who}" isn't on the suspect list (${m.suspects.join(', ')}).`, 'err');
    const missing = m.required.filter((id) => !w.found.has(id));
    if (who === m.culprit && missing.length) {
      addTrace(6);
      return out(`${m.post.handle}: "${who}? maybe. but i can't take that to anyone without proof." (${missing.length} key piece${missing.length > 1 ? 's' : ''} of evidence missing. type \`evidence\`.) trace +6`, 'warn');
    }
    w.accused = who;
    if (who === m.culprit) {
      objective('accuse');
      for (const l of m.winText) out(l, 'ok');
      if (m.endings) {
        s.flags = { ...s.flags, chooseEnding: true };
        s.jobPhase = 'exfil';
        s.traceRate = 0;
        w.connected = null;
        s.objectives = [...s.objectives, { id: 'ending', text: 'choose: expose / go dark / flip', done: false }];
        say({ from: 'model', text: "we got him. your call now. expose, go dark, or flip. whatever you pick, i'm with you." });
        return;
      }
      return finishJob();
    }
    for (const l of m.wrongText(who)) out(l, 'err');
    s.flags = { ...s.flags, caseBlown: true };
    burn(true);
  }

  function doEnding(kind: Ending) {
    if (!s.flags.chooseEnding || !w.mission?.endings) return out('nothing to choose yet.', 'warn');
    s.ending = kind;
    s.flags = { ...s.flags, chooseEnding: false };
    objective('ending');
    out(`[ending] ${ENDINGS[kind].title}`, 'ok');
    for (const l of ENDINGS[kind].lines) out(l, 'sys');
    finishJob();
  }

  function finishJob() {
    const m = w.mission;
    const id = s.activeJobId;
    const post = s.forum.find((p) => p.id === id);
    const g = w.garage;
    const pay = m ? (m.endings && s.ending ? ENDINGS[s.ending].payout : m.payout) : g ? GARAGE_PAYOUT : PAYOUT;
    s.jobPhase = 'paid';
    s.traceRate = 0;
    w.connected = null;
    s.stats = { ...s.stats, jobsClosed: s.stats.jobsClosed + 1 };
    if (id) s.stats = recordRun(s.stats, id, w.runT);
    s.xmr = +(s.xmr + pay).toFixed(3);
    s.forum = s.forum.map((p) => (p.id === id ? { ...p, status: 'done' } : p));
    if (!m) objective('out');
    out(`[payout] +${pay} XMR from ${post?.handle ?? 'the client'}`, 'ok');
    const before = titleFor(s.rep);
    const gain = m ? m.rep + (s.trace < 30 ? 1 : 0) + (w.caughtSlips ? 1 : 0) : g ? GARAGE_REP + (g.spotted === 0 ? 1 : 0) : 3 + (w.logsWiped ? 1 : 0) + (s.trace < 20 ? 1 : 0);
    s.rep += gain;
    out(`[rep] +${gain}  ·  you are now: ${titleFor(s.rep)}`, 'ok');
    if (titleFor(s.rep) !== before) say({ from: 'sys', text: `board admin: congrats on the promotion, ${titleFor(s.rep)}. the black market tab is open to you now.` });
    unlock('first');
    if (!w.askedGhost) unlock('solo');
    if (s.trace < 20) unlock('quiet');
    if (g) unlock('onfoot');
    if (!m && !g) {
      s.flags = { ...s.flags, tutDone: true };
      if (w.logsWiped) unlock('clean');
      if (w.foundOnsite) unlock('onfoot');
    }
    s.event = null;
    s.pcap = null; // give the right CRT back to the contract board
    // the gym's made-up password counts as caught if you never typed it
    if (!m && !g && s.flags.ghostLied && !w.trustedFakePass) { w.caughtSlips++; s.ghost = { ...s.ghost, caught: Math.min(s.ghost.slips, s.ghost.caught + 1) }; }
    remember(true);
    s.debrief = m ? m.debrief({ found: w.found, win: true, accused: w.accused, ghostSlips: w.ghostSlips, caughtSlips: w.caughtSlips, trace: s.trace }) : g ? garageDebrief({ ...g, win: true }) : buildDebrief();
    if (m?.endings && s.ending) {
      s.debrief = [...s.debrief, { ...ENDINGS[s.ending].lesson, good: true }];
      if (s.ending === 'expose') s.rep = Math.max(s.rep, 20);
      say({ from: 'model', text: s.ending === 'dark' ? '...' : s.ending === 'flip' ? 'blue team, huh. i can work with that.' : 'legend. told you.' });
    }
    unlockPosts();
    if (m || g) return;
    // story beat
    s.flags = { ...s.flags, webcam: true };
    webcamTimer = 7;
    setTimeout(() => {
      say({ from: 'sys', text: 'unknown_sender: cute work at the gym. you left the parking lot at 6:04. -r' });
      emit();
    }, 2500);
  }

  function burn(wrongCall = false) {
    const m = w.mission;
    s.jobPhase = 'burned';
    s.stats = { ...s.stats, burns: s.stats.burns + 1 };
    s.flags = { ...s.flags, chooseEnding: false };
    s.traceRate = 0;
    w.connected = null;
    // a burned contract stays on your desk ('taken'), never 'done': it must not count toward the finale
    if (w.garage) { out('!!! dale called it in on his radio. you walk out fast. test failed.', 'err'); s.flags = { ...s.flags, onsite: false }; }
    else if (m && !wrongCall) for (const l of m.burnText) out(l, 'err');
    else if (!m) out('!!! TRACE COMPLETE. relay severed. you got burned.', 'err');
    if (!wrongCall) unlock('burned');
    s.event = null;
    say({ from: 'model', text: wrongCall ? "wrong name. the real one heard us coming. read the debrief, then `retry`." : "we're burned. pull the plug. read the debrief, then `retry` and try a quieter route." });
    s.pcap = null;
    remember(false);
    s.debrief = m ? m.debrief({ found: w.found, win: false, accused: w.accused, ghostSlips: w.ghostSlips, caughtSlips: w.caughtSlips, trace: s.trace }) : w.garage ? garageDebrief({ ...w.garage, win: false }) : buildDebrief();
  }

  /** If a job sits with no new objective or evidence for a while, ghost offers the current hint once
   *  per stage (sooner on the first job). Returns true when it spoke. */
  function stuckNudge(dt: number): boolean {
    if (!s.activeJobId || !['briefed', 'recon', 'inside'].includes(s.jobPhase) || s.flags.onsite || s.flags.chooseEnding || s.flags.ghostOffline || s.flags.aiOffline) return false;
    const key = `${s.activeJobId}:${s.objectives.filter((o) => o.done).length}:${w.found.size}:${w.garage?.notes.size ?? 0}`;
    if (key !== w.progressKey) { w.progressKey = key; w.stuckT = 0; w.nudged = false; return false; }
    if (w.nudged) return false;
    w.stuckT += dt;
    if (w.stuckT < (s.activeJobId === JOB_ID ? STUCK_FIRST_JOB : STUCK_AFTER)) return false;
    w.nudged = true;
    const tip = w.mission ? w.mission.hint(w.found) : w.garage ? null : gymHint(s, w);
    if (!tip) return false;
    say({ from: 'model', text: `stuck? ${idleBanter(s)} ${ghostText(s, tip)}${s.jobPhase === 'inside' ? ' and remember, trace only climbs while we are connected.' : ''}` });
    return true;
  }

  /** ghost files the case away (win or burn) so it can bring it up later */
  function remember(win: boolean) {
    if (!s.activeJobId) return;
    const memo = { id: s.activeJobId, win, slips: w.ghostSlips, caught: w.caughtSlips };
    s.ghost = { ...s.ghost, cases: [...s.ghost.cases, memo].slice(-20) };
  }

  // ---- mid-contract save / resume ----------------------------------------
  const BITS = ['scanned', 'scannedSignage', 'readNotes', 'sniffed', 'foundOnsite', 'usedCrack', 'touchedCam', 'trustedFakePass', 'logsWiped', 'askedGhost'] as const;
  const NUMS = ['cmdsInside', 'triages', 'ghostSlips', 'caughtSlips', 'runT'] as const;

  function jobSnapshot(): JobSave | null {
    if (!s.activeJobId || !['briefed', 'recon', 'inside', 'exfil'].includes(s.jobPhase)) return null;
    const g = w.garage;
    return {
      id: s.activeJobId,
      phase: s.jobPhase,
      trace: s.trace,
      objectives: s.objectives.map((o) => ({ ...o })),
      log: [...s.log],
      flags: { ...s.flags },
      connected: w.connected?.id ?? null,
      authed: [...w.authed],
      roots: [...w.roots],
      users: { ...w.users },
      found: [...w.found],
      cwd: { ...w.cwd },
      marks: { ...w.marks },
      bits: Object.fromEntries(BITS.map((k) => [k, w[k]])),
      nums: Object.fromEntries(NUMS.map((k) => [k, w[k]])),
      tvMsg: w.tvMsg,
      accused: w.accused,
      garage: g ? { notes: [...g.notes], opened: g.opened, spotted: g.spotted, wrong: g.wrong } : null,
    };
  }

  /** Your relay box after a load: home files, every finished case's files, plus the job you're on. */
  function rebuildRelay(activeId: string | null): VFS {
    let relay = relayFs();
    for (const m of INVESTIGATIONS) {
      const st = s.forum.find((p) => p.id === m.id)?.status;
      if (st === 'done' || m.id === activeId) relay = { ...relay, ...m.caseFiles() };
    }
    if (activeId === JOB_ID) relay['/home/n0body/captures/neonguest-lot.pcap'] = pcapNode(neonGuestCapture());
    return relay;
  }

  /** Put a saved contract back on your desk exactly where it was (minus the 3D walk and the open viewer). */
  function restoreJob(j: JobSave): boolean {
    const post = s.forum.find((p) => p.id === j.id);
    if (!post || post.status !== 'taken') return false;
    const def = INVESTIGATIONS.find((m) => m.id === j.id) ?? null;
    if (!def && j.id !== JOB_ID && j.id !== GARAGE_ID) return false;
    w = freshInternal(def ? def.hosts() : j.id === GARAGE_ID ? [] : neonGymHosts());
    w.mission = def;
    w.relay = rebuildRelay(j.id);
    for (const k of BITS) if (typeof j.bits[k] === 'boolean') w[k] = j.bits[k];
    for (const k of NUMS) if (typeof j.nums[k] === 'number') w[k] = j.nums[k];
    w.authed = new Set(j.authed.filter((id) => w.hosts.some((h) => h.id === id)));
    w.roots = new Set((j.roots ?? []).filter((id) => w.hosts.some((h) => h.id === id)));
    w.users = { ...(j.users ?? {}) };
    w.found = new Set(j.found.filter((id) => def?.clues.some((c) => c.id === id)));
    w.cwd = { ...j.cwd };
    w.marks = { ...j.marks };
    w.tvMsg = j.tvMsg;
    w.accused = j.accused;
    if (j.id === GARAGE_ID) w.garage = j.garage ? { notes: new Set(j.garage.notes), opened: j.garage.opened, spotted: j.garage.spotted, wrong: j.garage.wrong } : { notes: new Set(), opened: false, spotted: 0, wrong: 0 };
    s.activeJobId = j.id;
    s.trace = j.trace;
    s.objectives = j.objectives;
    s.log = j.log;
    s.flags = { ...s.flags, ...j.flags, onsite: false, webcam: false };
    s.debrief = null;
    s.pcap = null;
    s.event = null;
    const host = j.connected ? w.hosts.find((h) => h.id === j.connected) ?? null : null;
    w.connected = host;
    // the garage walk can't resume mid-level: you're back at the car
    s.jobPhase = j.id === GARAGE_ID && j.phase === 'inside' ? 'briefed' : host ? 'inside' : j.phase === 'inside' ? 'recon' : j.phase;
    s.traceRate = host && s.jobPhase === 'inside' ? insideRate() : 0;
    out(`[save] resumed: ${post.title}  (trace ${Math.round(s.trace)}%${host ? `, still on ${host.name}` : ''}). ${def || j.id === GARAGE_ID ? '`evidence` shows what you have.' : '`status` to get your bearings.'}`, 'sys');
    syncMap();
    return true;
  }

  /** Contracts open up as your rep grows. */
  function unlockPosts(quiet = false) {
    const done = new Set(s.forum.filter((p) => p.status === 'done').map((p) => p.id));
    s.forum = s.forum.map((p) => (p.status === 'locked' && p.minRep !== undefined && s.rep >= p.minRep && (p.after ?? []).every((id) => done.has(id)) ? { ...p, status: 'open' } : p));
    // new game+: the Flip ending puts the task force's blue-team cases on the board
    if (s.ending === 'flip') {
      for (const m of INVESTIGATIONS.filter((x) => x.ngPlus && !s.forum.some((p) => p.id === x.id))) {
        s.forum = [...s.forum, { id: m.id, ...m.post, status: savedNg[m.id] ?? 'open' }];
        if (!quiet) say({ from: 'sys', text: `taskforce_dana: new game+ unlocked. your first blue-team case is on the board: ${m.post.title.split('//')[1]?.trim() ?? m.post.title}` });
      }
    }
    savedNg = {};
  }

  function buildDebrief(): DebriefItem[] {
    const items: DebriefItem[] = [];
    items.push({
      topic: 'Recon',
      whatHappened: w.scanned ? 'you mapped the network before touching anything.' : 'you went in blind.',
      realWorld: 'admins keep an inventory of every device on their network so nothing unknown sits there.',
      good: w.scanned,
    });
    items.push({
      topic: 'Network segmentation',
      whatHappened: 'the guest wifi could reach the front desk PC and the signage box.',
      realWorld: 'guest wifi should be isolated from staff devices (separate VLAN / client isolation).',
      good: true,
    });
    items.push({
      topic: 'Credentials',
      whatHappened: w.sniffed && !w.foundOnsite
        ? 'you sniffed the signage login out of plain-text HTTP on the guest wifi.'
        : w.foundOnsite
        ? 'you walked into the gym and read the signage login off a sticky note on the front desk monitor.'
        : w.readNotes
        ? 'you found the signage login in a plain-text notes file on an open share.'
        : w.usedCrack
          ? 'you brute-forced the login. it worked, but it was loud.'
          : 'you never got valid credentials.',
      realWorld: w.sniffed && !w.foundOnsite
        ? 'admin panels should only speak HTTPS, and guest wifi should never see staff traffic at all.'
        : w.foundOnsite
        ? 'physical security counts: no passwords on sticky notes, screens facing away from the public, staff trained to notice lingering visitors.'
        : 'never store passwords in shared text files; use a password manager and lock down file shares.',
      good: w.readNotes && !w.usedCrack,
    });
    if (w.usedCrack)
      items.push({
        topic: 'Noisy tools',
        whatHappened: 'the brute-force attempt spiked your trace.',
        realWorld: 'account lockout and failed-login alerts catch brute force fast.',
        good: false,
      });
    if (w.roots.has('sign'))
      items.push({
        topic: 'Factory defaults',
        whatHappened: 'you escalated with the untouched admin/admin account and sudo.',
        realWorld: 'disable or rotate every vendor account at install. an unpatched default is a permanent back door.',
        good: true,
      });
    if (s.flags.flagCaptured)
      items.push({
        topic: 'Proof of access',
        whatHappened: 'you pulled /root/flag.txt, so the client can verify the box was really owned.',
        realWorld: 'hash or ticket your findings so the evidence survives you leaving the shell.',
        good: true,
      });
    if (w.trustedFakePass)
      items.push({
        topic: 'Check your AI',
        whatHappened: 'ghost made up a password and you used it.',
        realWorld: 'verify AI output before acting on it. it can sound sure and still be wrong.',
        good: false,
      });
    if (w.touchedCam)
      items.push({
        topic: 'Monitored devices',
        whatHappened: 'you poked the camera recorder, which reports to an outside security company.',
        realWorld: 'monitored systems and alerting are why defenders spot intruders.',
        good: false,
      });
    items.push({
      topic: 'Covering tracks',
      whatHappened: w.logsWiped ? 'you wiped your entries from the signage logs.' : 'your IP is still in their logs.',
      realWorld: 'send logs to a separate server (central logging / SIEM) so an intruder cannot erase them.',
      good: w.logsWiped,
    });
    return items;
  }

  // ---- terminal ------------------------------------------------------
  function runCommand(raw: string, viaGhost = false): void {
    const m = w.mission;
    if (!m) runInner(raw, viaGhost);
    else {
      const host = w.connected?.id ?? null;
      capture = [];
      captureOk = true;
      runInner(raw, viaGhost);
      const text = capture.slice(1).join('\n'); // skip the echoed prompt line
      capture = null;
      const noise = w.mission === m ? m.noisy?.(raw.trim(), host) ?? 0 : 0;
      if (noise) addTrace(noise);
      checkClues({ line: raw.trim(), out: text, host, ok: captureOk });
    }
    // festival: the rig API accepted DROP, and looking at the bridge confirms it
    if (s.activeJobId === 'festival-glitch') {
      if (w.httpState.rig?.vars.scene === 'DROP' && !s.objectives.find((o) => o.id === 'scene')?.done) {
        objective('scene');
        out('[rig] scene DROP accepted. the stage washes warm.', 'ok');
      }
      if (s.objectives.find((o) => o.id === 'scene')?.done && /10\.13\.5\.21|dmx-bridge/.test(raw) && !s.objectives.find((o) => o.id === 'confirm')?.done) {
        objective('confirm');
        out('[bridge] universe 1 is running warm wash + haze. confirmed.', 'ok');
      }
    }
    const sign = w.httpState.sign;
    if (s.activeJobId === JOB_ID && sign?.vars.pushed === '1' && sign.vars.msg) {
      w.tvMsg = sign.vars.msg;
      s.flags = { ...s.flags, tvsHacked: true };
      if (!s.objectives.find((o) => o.id === 'tv')?.done) {
        objective('tv');
        out('[signage] playlist accepted. both displays picked it up on their next poll.', 'ok');
        out('(somewhere a guy on a treadmill just laughed)', 'sys');
        say({ from: 'model', text: 'it is on the TVs. now the part people skip: clean your log entries and get off the box.' });
      }
    }
    // A ghost reply can run several commands in one dispatch; resolve each one's trace first.
    if (s.trace >= 100 && s.jobPhase !== 'burned' && s.jobPhase !== 'paid') burn();
  }

  function runInner(raw: string, viaGhost: boolean): void {
    const input = raw.trim();
    if (!input) return;
    // an open ssh prompt swallows the next line as the password, like a real session
    if (w.net.pending?.kind === 'ssh-pass') {
      const p = w.net.pending;
      const host = w.hosts.find((h) => h.id === p.host);
      w.net.pending = null;
      out(`${p.user}@${host?.ip}'s password: ${'*'.repeat(Math.min(16, input.length))}`, 'in');
      if (host && sshCheck(host, p.user, input)) {
        addTrace(0.5);
        completeLogin(host, p.user);
      } else {
        addTrace(4);
        out('Permission denied, please try again.', 'err');
        writeLog(`ssh FAILED user=${p.user}`);
      }
      return;
    }
    out(`${w.connected ? w.connected.name : 'n0body@relay'}$ ${input}${viaGhost ? '   # ghost' : ''}`, 'in');
    const [cmd, ...rest] = input.split(/\s+/);
    const arg = rest.join(' ');
    const stages = tokenize(input);
    if (!stages.length) return out('shell: syntax error (unclosed quote or empty pipe stage)', 'err');
    if (s.jobPhase === 'burned' && !['help', 'clear', 'reset', 'retry', 'tutorial', 'gig', 'shift', 'solve', 'shop', 'buy', 'rep', 'whoami', 'achievements'].includes(cmd)) {
      out('relay is down. you are burned. type `retry`.', 'err');
      return;
    }
    if (w.connected) {
      w.cmdsInside++;
      addTrace(0.6);
      if (s.trace >= 100) return burn();
    }

    // the fake shell toolkit: pipes, or any toolkit verb (game `crack <host>` stays a game verb)
    const lc = cmd.toLowerCase();
    if (lc === 'find' && rest.includes('-perm') && w.connected) return doFindPerm(rest, w.connected);
    if (['ssh', 'curl', 'wget', 'gobuster', 'sqlmap', 'hydra', 'id', 'uname', 'ps', 'sudo', 'md5sum', 'scp', 'searchsploit', 'exploit'].includes(lc)) {
      if (doNet(input, lc, stages[0].slice(1))) return;
    }
    const ending = s.flags.chooseEnding ? parseEnding(lc, rest.join(' ')) : null;
    if (ending) return doEnding(ending);
    const crackHash = lc === 'crack' && rest.length >= 2;
    if (stages.length > 1 || (SHELL_COMMANDS.has(lc) && (lc !== 'crack' || crackHash))) {
      if (stages.some((st) => !SHELL_COMMANDS.has(st[0]))) {
        const bad = stages.find((st) => !SHELL_COMMANDS.has(st[0]))![0];
        return out(`${bad}: can't be piped. pipes work with the toolkit: ${[...SHELL_COMMANDS].join(' ')}`, 'err');
      }
      return shell(input);
    }

    switch (lc) {
      case 'help':
        if (arg) return out(helpFor(arg) ?? `help: no entry for "${arg}". try \`help\` for the list.`, helpFor(arg) ? 'sys' : 'err');
        out(
          [
            'scan [-sV] [-p 22,80] [host]   nmap-style scan of hosts you can reach',
            'ssh <user>@<host>   open a shell (prompts for the password)',
            'curl [-s -i -L -u user:pass -X M -d DATA -H "K: v" -o FILE] URL',
            'wget URL [-O file]  gobuster dir -u URL -w LIST  hydra -l u -P LIST ssh://host  sqlmap -u URL [--dump]',
            '  sudo -l | sudo -i   id   uname -a   ps aux   md5sum FILE   searchsploit TERM   exploit CVE   scp user@host:/path .',
            'connect <host|ip>    raw session on an open box (no login)',
            'login <user> <pass>  log in on a session you already opened',
            'crack <host|ip>      old-style brute force (works, but LOUD)',
            '',
            'toolkit (works on the files of whatever box you are on, pipes with |):',
            '  ls [-la]  cd  pwd  cat  head/tail -n N  wc -l  grep [-i -v -c -n]  sort [-n -r -k N -t C]',
            '  uniq [-c]  cut -d C -f N  awk \'{print $N}\'  find / -name \'*.log\'  file  strings',
            '  base64 [-d]  xxd [-p | -r -p]  hashid <hash>  crack <hash> <wordlist>',
            '  sql "SELECT ... FROM table WHERE ..."   pcap read <file> | pcap follow <file> <stream>',
            '',
            'tv list | tv set "msg"   signage only',
            'logs / cleanup       view / wipe your log entries on this host',
            'disconnect           leave the host',
            'gig / shift <n> / solve <text>   side gig: crack a caesar cipher for cash',
            'shop / buy <item>    black market upgrades',
            'investigations: evidence (case notes)   accuse <name> (close the case, wrong name = blown)',
            'packet viewer: pcap read <file> | wireshark <file>   pcap filter <expr>   pcap follow <n>   pcap close',
            'status, whoami, rep, achievements, clear, retry, reset (wipe the save, start over)   progress autosaves',
            'tutorial off|on      ghost walks you through the first job walkthrough',
            'help <command>       details + examples, e.g. `help grep`',
          ].join('\n'),
          'sys',
        );
        return;
      case 'clear':
        s.terminal = [];
        return;
      case 'reset':
        s = { ...freshState(), ai: s.ai, resets: s.resets + 1 };
        w = freshInternal();
        out('new identity loaded. old save wiped.', 'sys');
        return;
      case 'whoami':
        if (w.connected) return out(`${w.users[w.connected.id] ?? w.connected.user ?? 'guest'}`, 'out');
        out(`${s.handle} (rep ${s.rep})`);
        return;
      case 'rep':
        out(`${s.handle}  ·  ${titleFor(s.rep)} (rep ${s.rep})  ·  wallet ${s.xmr.toFixed(3)} XMR`);
        return;
      case 'achievements':
        out(ACHIEVEMENTS.map((a) => `  [${s.achievements.includes(a.id) ? 'x' : ' '}] ${a.name.padEnd(16)} ${a.text}`).join('\n'));
        return;
      case 'shop':
        out(SHOP.map((i) => `  ${i.id.padEnd(9)} ${i.price.toFixed(2)} XMR  ${has(i.id) ? '(owned) ' : ''}${i.name}: ${i.blurb}`).join('\n') + '\n  buy <id> to purchase.', 'sys');
        return;
      case 'buy':
        return buy(arg);
      case 'retry':
        return retry();
      case 'gig':
        return startGig();
      case 'shift': {
        if (!s.gig) return out('no gig running. type `gig`.', 'warn');
        const n = parseInt(arg, 10);
        if (Number.isNaN(n)) return out('usage: shift <number>', 'err');
        out(`shift ${n}: ${caesar(s.gig.cipher, -n)}`);
        return;
      }
      case 'solve':
        return solveGig(arg);
      case 'status':
        out(`job: ${s.activeJobId ?? 'none'}  phase: ${s.jobPhase}  trace: ${Math.round(s.trace)}%`);
        return;
      case 'accuse':
        return doAccuse(arg);
      case 'tutorial': {
        const off = /^(off|skip|stop|no)$/i.test(arg);
        s.flags = off ? { ...s.flags, tutSkipped: true } : { ...s.flags, tutSkipped: false, tutDone: false };
        out(off ? 'tutorial off. `tutorial on` brings the walkthrough back.' : 'tutorial on. ghost will walk you through the gym job.', 'sys');
        return;
      }
      case 'evidence':
      case 'case':
      case 'notes':
        return doEvidence();
      case 'wireshark':
      case 'sharkfin':
        return arg ? shell(`pcap read ${arg}`) : out(s.pcap ? 'viewer already open. `pcap filter <expr>`, `pcap follow <n>`, `pcap close`.' : 'usage: wireshark <file.pcap>', s.pcap ? 'sys' : 'err');
      case 'scan':
      case 'nmap':
        return doScan(rest);
      case 'connect':
      case 'ssh':
        return doConnect(arg);
      case 'login':
        return doLogin(rest[0], rest[1]);
      case 'crack':
        return doCrack(arg);
      case 'tv':
        return doTv(arg);
      case 'logs':
        return doLogs();
      case 'cleanup':
      case 'wipe':
        return doCleanup();
      case 'disconnect':
      case 'exit':
        return doDisconnect();
      default:
        out(`${cmd}: command not found. try \`help\`.`, 'err');
    }
  }

  function buy(id: string) {
    const item = SHOP.find((i) => i.id === id.trim());
    if (!item) return out('buy: no such item. type `shop`.', 'err');
    if (has(item.id)) return out(`you already own the ${item.name}.`, 'warn');
    if (s.xmr < item.price) return out(`not enough XMR. ${item.name} costs ${item.price.toFixed(2)}, you have ${s.xmr.toFixed(3)}.`, 'err');
    s.xmr = +(s.xmr - item.price).toFixed(3);
    s.upgrades = [...s.upgrades, item.id];
    out(`[black market] bought ${item.name}. ${item.blurb}`, 'ok');
    unlock('shopper');
    if (w.connected && item.id === 'relay') s.traceRate = insideRate();
  }

  function retry() {
    if (s.jobPhase !== 'burned') return out('nothing to retry. you are not burned.', 'warn');
    const id = s.activeJobId ?? JOB_ID;
    w = freshInternal();
    s.activeJobId = null;
    s.trace = 0;
    s.traceRate = 0;
    s.jobPhase = 'idle';
    s.debrief = null;
    s.objectives = [];
    s.log = [];
    s.event = null;
    s.flags = { ...s.flags, foundCreds: false, onsiteBusted: false, tvsHacked: false, chooseEnding: false, garageOpen: false, onsite: false, ghostLied: false };
    s.forum = s.forum.map((p) => (p.id === id ? { ...p, status: 'open' } : p));
    out('new relay, new route. the contract is back on the board.', 'sys');
    syncMap();
  }

  function startGig() {
    if (w.connected) return out('finish what you are doing first.', 'warn');
    s.gig = newGig(s.gigsSolved);
    out(`[side gig] a dead drop showed up on the board. decode it for ${s.gig.reward.toFixed(2)} XMR:`, 'sys');
    out(`    ${s.gig.cipher}`, 'warn');
    out(`    hint: ${s.gig.hint}   ·   try: shift <n>, then: solve <plain text>`, 'sys');
  }

  function solveGig(answer: string) {
    if (!s.gig) return out('no gig running. type `gig`.', 'warn');
    const want = s.gig.plain.toLowerCase().replace(/[^a-z ]/g, '').trim();
    const got = answer.toLowerCase().replace(/[^a-z ]/g, '').trim();
    if (got !== want) return out('nope. that is not it. try a different shift.', 'err');
    s.xmr = +(s.xmr + s.gig.reward).toFixed(3);
    s.rep += 1;
    unlockPosts();
    s.gigsSolved += 1;
    out(`[side gig] decoded. +${s.gig.reward.toFixed(2)} XMR, +1 rep (${titleFor(s.rep)}).`, 'ok');
    s.gig = null;
    if (s.gigsSolved >= 3) unlock('codebreaker');
  }

  function needJob(): boolean {
    if (!s.activeJobId) {
      out('no active contract. pick one on the board first.', 'warn');
      return false;
    }
    if (s.jobPhase === 'paid') {
      out('that contract is closed and paid. take a new one from the board.', 'warn');
      return false;
    }
    return true;
  }

  function doScan(args: string[]) {
    if (!needJob()) return;
    if (w.garage) return out('no network on this job. it is on foot: press `g` in the room to go to the garage.', 'warn');
    const o = parseScanArgs(args);
    if (typeof o === 'string') return out(o, 'err');
    const fromSign = w.connected?.id === 'sign';
    let pool: Host[];
    let range: string;
    if (fromSign) {
      w.scannedSignage = true;
      pool = w.hosts.filter((h) => h.hiddenUntil === 'signage');
      range = '10.0.7.40/30 via signage-ctl';
    } else {
      w.scanned = true;
      pool = w.hosts.filter((h) => h.hiddenUntil !== 'signage');
      range = w.mission?.subnet ?? '10.0.7.0/24';
    }
    let hosts = pool;
    let ips = fromSign ? 4 : 256;
    if (o.target && !/\/\d+$/.test(o.target)) {
      const h = hostBy(o.target);
      if (!h || !pool.includes(h)) {
        out(`Starting nmap-lite 7.94 (undercity build)
Note: Host seems down. If it is really up, but blocking our ping probes, try -Pn
Nmap done: 1 IP address (0 hosts up) scanned in 3.04 seconds`, 'warn');
        addTrace(1);
        return;
      }
      hosts = [h];
      ips = 1;
      range = h.ip;
    }
    if (s.jobPhase === 'briefed') s.jobPhase = 'recon';
    out(scanReport(hosts, o, range, ips));
    if (!fromSign) objective('recon');
    // version probes talk to every service: louder than a ping sweep
    addTrace(fromSign ? 1 : 3 + (o.versions ? 2 : 0) + (o.ports && o.ports.length > 1000 ? 3 : 0));
    syncMap();
  }

  /** Run a toolkit pipeline against the box you are on (or your own relay). */
  function shellCtx(quiet = false): ShellCtx | null {
    const h = w.connected;
    if (h && h.access === 'login' && !w.authed.has(h.id)) return null;
    const key = h ? h.id : 'relay';
    const fs = h ? (w.fsCache[key] ??= buildFs(h)) : w.relay;
    return {
      fs,
      cwd: w.cwd[key] ?? (h ? hostHome(h) : '/home/n0body'),
      tables: h?.tables,
      onRead: quiet ? undefined : (path) => onFileRead(h, path),
    };
  }

  /** Context for network verbs. `h` null = your relay. */
  function netCtx(h: Host | null): NetCtx | null {
    if (h && h.access === 'login' && !w.authed.has(h.id)) return null;
    const key = h ? h.id : 'relay';
    const fs = h ? (w.fsCache[key] ??= buildFs(h)) : w.relay;
    const cwd = w.cwd[key] ?? (h ? hostHome(h) : '/home/n0body');
    h?.accounts?.forEach((a) => (fs[`${a.home}/.profile`] ??= { content: `# ~${a.user}\nexport PATH=$PATH:/usr/local/bin`, owner: a.user }));
    const peers = Object.fromEntries(w.hosts.filter((x) => visible(x)).flatMap((x) => [[x.ip, x], [x.name, x]]));
    const relay: Host = { ip: '10.0.7.88', id: 'relay', name: 'relay', kind: 'server', access: 'open', files: [], banner: 'your relay', via: peers };
    return {
      host: h ?? relay,
      cwd,
      fs,
      authed: h ? w.authed.has(h.id) : true,
      user: h ? w.users[h.id] ?? h.user ?? 'guest' : 'n0body',
      net: w.net,
      http: h ? (w.httpState[h.id] ??= newHttpState()) : newHttpState(),
      out: (text, kind = 'out') => out(text, kind),
      trace: addTrace,
      write: (p, content) => { const full = resolve(cwd, p); fs[full] = { content }; return full; },
      wordlist: (name) => {
        const p = resolve(cwd, name);
        const n = fs[p] ?? w.relay[p];
        if (n) return n.content.split('\n').filter(Boolean);
        if (/user/i.test(name)) return ['admin', 'root', 'guest', 'signage', 'operator', 'manager', 'support'];
        if (/common|dir|word/i.test(name)) return ['admin', 'login', 'api', 'backup', 'config', 'robots.txt', 'playlist', 'status', 'private', 'logs', 'scores'];
        return null;
      },
    };
  }

  function visibleHosts(): Host[] {
    return w.hosts.filter((h) => visible(h));
  }

  /** Wire a host's peers so names/IPs resolve the way a real box on that subnet would. */
  function wire(h: Host) {
    if (!h.via) h.via = Object.fromEntries(visibleHosts().flatMap((x) => [[x.ip, x], [x.name, x]]));
    return h;
  }

  function doNet(line: string, cmd: string, rest: string[]): boolean {
    const lc = cmd.toLowerCase();
    const target = netCtx(w.connected);
    const from = target ?? netCtx(null);
    if (!from) return false;
    if (lc === 'ssh') {
      const t = sshTarget(rest, from);
      if (typeof t === 'string') { out(t, 'err'); return true; }
      if (w.authed.has(t.host.id) && w.users[t.host.id] === t.user) { out(`already logged in on ${t.host.name} as ${t.user}.`, 'warn'); return true; }
      if (t.host.user === t.user && t.host.pass === undefined) { completeLogin(t.host, t.user); return true; }
      w.net.pending = { kind: 'ssh-pass', user: t.user, host: t.host.id };
      out(`${t.user}@${t.host.ip}'s password:`, 'sys');
      return true;
    }
    const h = wire(from.host);
    from.host = h;
    from.http = w.httpState[h.id] ??= newHttpState();
    const needsHost = ['md5sum', 'id', 'uname', 'ps', 'sudo', 'scp', 'exploit'].includes(lc);
    if (needsHost && !target) { out('not connected to a host.', 'err'); return true; }
    switch (lc) {
      case 'curl': {
        const u = rest.find((a) => /^https?:/.test(a));
        const hp = u?.match(/^https?:\/\/([^/:]+)/)?.[1];
        const th = hp ? from.host.via?.[hp] : null;
        if (th) return runCurl(rest, { ...from, host: wire(th), http: (w.httpState[th.id] ??= newHttpState()) }), true;
        return runCurl(rest, from), true;
      }
      case 'wget': {
        const outIdx = rest.findIndex((a) => a === '-O' || a === '--output-document');
        const url = rest.find((a) => !a.startsWith('-') && !(outIdx >= 0 && rest[outIdx + 1] === a)) ?? '';
        if (!url) { out('usage: wget URL [-O file]', 'err'); return true; }
        const name = outIdx >= 0 ? rest[outIdx + 1] : url.split('/').pop() || 'index.html';
        runCurl(['-s', '-o', name, url], from);
        return true;
      }
      case 'gobuster': return runGobuster(rest, from), true;
      case 'sqlmap': return runSqlmap(rest, from), true;
      case 'hydra': return runHydra(rest, from), true;
      case 'md5sum': {
        for (const f of rest) {
          const p = resolve(from.cwd, f);
          const n = from.fs[p];
          if (!n) out(`md5sum: ${f}: No such file or directory`, 'err');
          else out(`${md5(n.content)}  ${f}`);
        }
        return true;
      }
      case 'id': {
        const u = from.user;
        out(`uid=${u === 'root' ? 0 : 1001}(${u}) gid=${u === 'root' ? 0 : 1001}(${u}) groups=${u === 'root' ? '0(root)' : `1001(${u}),27(sudo)`}`);
        return true;
      }
      case 'uname': {
        if (rest.includes('-a')) out(`Linux ${h.name} ${h.kernel ?? '6.1.0-18-amd64'} #1 SMP PREEMPT_DYNAMIC Debian 6.1.76-1 (2026-05-01) x86_64 GNU/Linux`);
        else out('Linux');
        return true;
      }
      case 'ps': {
        const rows = h.processes ?? ['root         1  0.0  0.1   6540  3080 ?        Ss   Nov14   0:01 /sbin/init'];
        out(['USER       PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND', ...rows.map((r, i) => r.replace(/^(\S+)/, '$1').padEnd(10) + ` ${(100 + i * 37).toString().padStart(5)}  0.0  0.1   9200  4100 ?        S    03:1${i % 9}   0:0${i % 9} ${r.split(/\s+/).slice(1).join(' ')}`)].join('\n'));
        return true;
      }
      case 'sudo': {
        const acct = h.accounts?.find((a) => a.user === from.user);
        if (!acct?.sudo) { out(`${from.user} is not in the sudoers file. This incident will be reported.`, 'err'); return true; }
        if (rest[0] === '-l') {
          out(`Matching Defaults entries for ${from.user} on ${h.name}:\n    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\n\nUser ${from.user} may run the following commands on ${h.name}:\n${acct.sudo === 'all' ? `    (ALL : ALL) ALL` : acct.sudo.map((s) => `    (root) NOPASSWD: ${s}`).join('\n')}`);
          return true;
        }
        if (rest[0] === '-i' || rest[0] === '-s' || rest[0] === 'su' || rest[0] === '-su') {
          if (w.roots.has(h.id)) { out('already root.'); return true; }
          w.roots.add(h.id);
          w.users[h.id] = 'root';
          out(`[sudo] password for ${from.user}: (accepted)\nroot@${h.name}:/# `, 'ok');
          return true;
        }
        const sub = rest.join(' ');
        if (!sub) { out('usage: sudo -l | sudo -i | sudo <command>', 'err'); return true; }
        w.roots.add(h.id); w.users[h.id] = 'root';
        out(`[sudo] password for ${from.user}: (accepted)`, 'ok');
        shell(sub);
        return true;
      }
      case 'searchsploit': {
        const q = rest.join(' ').toLowerCase();
        const rows = [...EXPLOITS, ...(h.exploits ?? []).map((e) => ({ ...e, match: h.version ?? h.name }))]
          .filter((e) => !q || e.title.toLowerCase().includes(q) || e.match.includes(q) || e.id.toLowerCase().includes(q));
        if (!rows.length) { out(`Exploits: No Results\nShellcodes: No Results`); return true; }
        out(['----------------------------------------------', ' Exploit Title                  |  Path', '----------------------------------------------', ...rows.map((e) => `${e.title.slice(0, 30).padEnd(31)}|  ${e.id}`), '----------------------------------------------'].join('\n'));
        return true;
      }
      case 'exploit': {
        const id = (rest[0] ?? '').toLowerCase();
        const ex = (h.exploits ?? []).find((e) => e.id.toLowerCase() === id);
        if (!ex) { out(`exploit: ${rest[0] ?? '?'}: not staged for this box. check searchsploit against -sV output.`, 'err'); return true; }
        out(`[*] staging ${ex.id}`);
        out(`[*] ${ex.title}`);
        if (ex.root) {
          w.roots.add(h.id); w.users[h.id] = 'root';
          out(`[*] shell returned. uid=0(root) gid=0(root)\nroot@${h.name}:/# `, 'ok');
        } else out('[*] exploit completed, no root. try another path.', 'warn');
        ctxTrace(4);
        return true;
      }
      case 'scp': {
        const spec = rest.find((a) => a.includes('@') && a.includes(':'));
        if (!spec) { out('usage: scp user@host:/path/to/file .', 'err'); return true; }
        const [left, right] = spec.split(':');
        const [user, hostPart] = left.split('@');
        const src = hostPart === h.ip || hostPart === h.name ? h : h.via?.[hostPart];
        if (!src) { out(`scp: ${hostPart}: no route`, 'err'); return true; }
        const acct = w.authed.has(src.id) || (src.accounts ?? []).some((a) => a.user === user && a.pass === '');
        if (!acct) { out(`scp: permission denied (no session on ${src.name})`, 'err'); return true; }
        const srcFs = w.fsCache[src.id] ??= buildFs(src);
        const path = src.ip === hostPart || src.name === hostPart ? right : spec.slice(spec.indexOf(':') + 1);
        const node = srcFs[path];
        if (!node) { out(`scp: ${path}: No such file or directory`, 'err'); return true; }
        const dest = right === '' ? resolutionFallback(path) : right;
        from.write(dest, node.content);
        out(`${path}   100%  ${node.content.length}   0.0KB/s   00:00`);
        return true;
      }
    }
    return false;
  }

  function resolutionFallback(p: string) { return p.split('/').pop() ?? 'file'; }
  function ctxTrace(n: number) { addTrace(n); }

  function doFindPerm(args: string[], h: Host): void {
    const suid = h.suid ?? [];
    const perms = args.find((a) => /^-?0?[46]000$/.test(a)) ?? '4000';
    const want = perms.includes('2000') ? 'g+s' : 'u+s';
    out(`${args.join(' ')} 2>/dev/null`);
    if (!suid.length) return out('(no interesting setuid binaries)');
    out(suid.map((s) => `${s.note ? `# ${s.note}\n` : ''}/usr${s.path.replace(/^\/usr/, '')}`).join('\n'));
    void want;
  }

  function completeLogin(h: Host, user: string) {
    w.authed.add(h.id);
    w.users[h.id] = user;
    w.connected = h;
    s.jobPhase = 'inside';
    s.traceRate = insideRate();
    out(`Welcome to ${h.kernel ? 'Debian GNU/Linux 12' : 'Linux'} (${h.kernel ?? '6.1.0-18-amd64'})!\n\n${h.ssh?.banner ?? h.banner}`, 'ok');
    if (h.id === 'sign') { objective('creds'); w.scannedSignage = true; }
    writeLog(`login ok user=${user}`);
    syncMap();
  }
  function shell(line: string) {
    const ctx = shellCtx();
    if (!ctx) return out('permission denied. log in first.', 'err');
    if (/\/root\//.test(line) && w.connected && !w.roots.has(w.connected.id) && w.users[w.connected.id] !== 'root') return out('permission denied. /root needs root.', 'err');
    const st = tokenize(line);
    // viewer-only subcommands: work on whatever capture the viewer has open
    if (st.length === 1 && st[0][0] === 'pcap' && (st[0][1] === 'filter' || (st[0][1] === 'follow' && st[0].length === 3) || st[0][1] === 'close')) return viewerCmd(st[0].slice(1));
    const r = runPipeline(line, ctx);
    w.cwd[w.connected ? w.connected.id : 'relay'] = ctx.cwd;
    if (r.out) out(r.out, r.ok ? 'out' : 'err');
    if (r.ok && st.length === 1 && st[0][0] === 'pcap' && (st[0][1] === 'read' || st[0][1] === 'follow') && st[0][2]) {
      const path = resolve(ctx.cwd, st[0][2]);
      const node = ctx.fs[path];
      if (node?.packets) {
        openViewer(path, node.packets);
        if (st[0][1] === 'follow') viewerOp('follow', parseInt(st[0][3] ?? '', 10));
      }
    }
  }

  function openViewer(path: string, packets: Packet[]) {
    if (s.pcap?.file !== path) s.pcap = { file: path, host: w.connected?.name ?? 'relay', packets, filter: '', selected: null, follow: null };
    s.pcap = { ...s.pcap!, opened: (s.pcap!.opened ?? 0) + 1 };
    out(`[sharkfin] opened ${path.split('/').pop()} (${packets.length} packets) in the packet viewer.`, 'sys');
  }
  function viewerCmd(args: string[]) {
    if (!s.pcap) return out('pcap: no capture open in the viewer. `pcap read <file>` first.', 'err');
    const [sub, ...rest] = args;
    if (sub === 'filter') {
      const expr = rest.join(' ');
      const r = filterPackets(s.pcap.packets, expr);
      if (r.error) return out(`pcap filter: ${r.error}`, 'err');
      viewerOp('filter', expr);
      return out(`display filter "${expr || '(none)'}": ${r.packets.length} of ${s.pcap.packets.length} packets`, 'out');
    }
    if (sub === 'follow') {
      const n = parseInt(rest[0], 10);
      if (Number.isNaN(n)) return out('usage: pcap follow <stream>', 'err');
      viewerOp('follow', n);
      return out(followStream(s.pcap.packets, n).map((m) => `${m.from === 'client' ? '>>' : '<<'} ${m.text}`).join('\n') || `no payload in stream ${n}`);
    }
    viewerOp('close', null);
  }
  /** Viewer state changes (from the terminal, ghost or the viewer window itself). */
  function viewerOp(op: 'filter' | 'select' | 'follow' | 'close', value: string | number | null | undefined) {
    if (!s.pcap) return;
    if (op === 'close') { s.pcap = null; return; }
    if (op === 'filter') s.pcap = { ...s.pcap, filter: String(value ?? ''), follow: null };
    if (op === 'select') s.pcap = { ...s.pcap, selected: typeof value === 'number' ? value : null };
    if (op === 'follow') s.pcap = { ...s.pcap, follow: typeof value === 'number' && !Number.isNaN(value) ? value : null };
    // what the player looked at: a packet with a password in it counts as finding the creds
    const pk = s.pcap.packets;
    const seen = op === 'select' ? pk.filter((p) => p.n === s.pcap!.selected) : op === 'follow' && s.pcap.follow !== null ? pk.filter((p) => p.stream === s.pcap!.follow) : [];
    if (seen.length) checkClues({ line: '', out: seen.map((p) => `${p.src} > ${p.dst} ${p.info}\n${p.payload ?? ''}`).join('\n'), host: w.connected?.id ?? null, ok: true });
    if (s.activeJobId === JOB_ID && seen.some((p) => /pass=Pump1tUp/.test(p.payload ?? ''))) {
      if (!w.readNotes) out('you spot it in plain text: user=signage pass=Pump1tUp! (urlencoded %21 = !)', 'ok');
      w.readNotes = true;
      w.sniffed = true;
      s.flags = { ...s.flags, foundCreds: true };
    }
  }

  /** ghost as copilot: toolkit triage on the box you're on. Returns null if it's not a toolkit ask. */
  function copilot(input: string): SidekickReply | null {
    const ctx = shellCtx(true);
    if (!ctx) {
      return /weird|triage|decode|base64|hash|grep|sql|capture|pcap|suspicious|outlier/i.test(input)
        ? { text: "can't read anything on this box until we're logged in.", run: [] }
        : null;
    }
    const sloppy = !has('ghost2') && w.triages % 3 === 0;
    const r = copilotReply(input, { fs: ctx.fs, cwd: ctx.cwd, tables: ctx.tables, exec: (l) => runPipeline(l, { ...ctx, onRead: undefined }), sloppy, lastSlip: w.lastSlip, focus: s.activeJobId ? `/home/n0body/cases/${s.activeJobId}/` : undefined, recent: s.terminal.slice(-12).map((l) => l.text).join('\n') });
    if (!r) return null;
    if (r.run.length && !r.fix && r.why !== 'reran with the right flags to check my own work.') w.triages++;
    if (r.slipped) { w.triages++; w.lastSlip = r; w.ghostSlips++; s.ghost = { ...s.ghost, slips: s.ghost.slips + 1 }; }
    else if (r.why === 'reran with the right flags to check my own work.') { w.lastSlip = null; w.caughtSlips++; s.ghost = { ...s.ghost, caught: Math.min(s.ghost.slips, s.ghost.caught + 1) }; }
    return { text: r.text, run: r.run, why: r.why || undefined, explain: r.explain };
  }

  function onFileRead(h: Host | null, path: string) {
    if (path === '/root/flag.txt') {
      objective('root');
      s.flags = { ...s.flags, flagCaptured: true };
    }
    if (h?.id === 'desk' && path.endsWith('/notes.txt')) {
      w.readNotes = true;
      s.flags = { ...s.flags, foundCreds: true };
    }
  }

  function doConnect(q: string) {
    if (!needJob()) return;
    if (w.garage) return out('nothing to connect to. this job is on foot: press `g` in the room.', 'warn');
    const h = hostBy(q);
    if (!h || !visible(h)) {
      out(`connect: no route to "${q}". scan first?`, 'err');
      return;
    }
    if (h.kind === 'tv') {
      out(`${h.name} is a display. control it from signage-ctl.`, 'warn');
      return;
    }
    w.connected = h;
    w.users[h.id] = h.user ?? 'guest';
    s.jobPhase = 'inside';
    s.traceRate = insideRate();
    out(`connected to ${h.name} (${h.ip})\n${h.banner}`, 'ok');
    if (h.connectTrace && w.mission) {
      addTrace(h.connectTrace);
      out(`!! someone else is logged into ${h.name} right now. they can see you too. trace +${h.connectTrace}`, 'err');
      say({ from: 'model', text: "heads up, we're not alone on this box. keep it short and targeted." });
    } else if (h.connectTrace) {
      w.touchedCam = true;
      addTrace(h.connectTrace);
      out(`!! session reported to outside monitoring. trace +${h.connectTrace}`, 'err');
      say({ from: 'model', text: "bad idea, that recorder phones home to a security company. get off it." });
    }
    if (h.access === 'login' && !w.authed.has(h.id)) out('login required: `login <user> <pass>`', 'warn');
    writeLog(`session from 10.0.7.88 (guest) to ${h.name}`);
    syncMap();
  }

  function doLogin(user?: string, pass?: string) {
    const h = w.connected;
    if (!h) return out('not connected to anything.', 'err');
    if (h.access !== 'login') return out('this host has no login.', 'warn');
    if (!user || !pass) return out('usage: login <user> <pass>', 'err');
    const acct = h.accounts
      ? h.accounts.find((a) => a.user === user && (a.pass === undefined || a.pass === pass))
      : user === h.user && pass === h.pass ? { user, pass, groups: [], home: hostHome(h) } : undefined;
    if (acct) {
      w.authed.add(h.id);
      w.users[h.id] = user;
      if (acct.sudo) w.roots.add(h.id);
      out(`welcome, ${user}.`, 'ok');
      if (h.id === 'sign') { objective('creds'); w.scannedSignage = true; }
      writeLog(`login ok user=${user}`);
    } else {
      addTrace(8);
      if (pass === 'admin123') { w.trustedFakePass = true; unlock('lied'); }
      out('access denied. (failed login logged)', 'err');
      writeLog(`login FAILED user=${user}`);
    }
    syncMap();
  }

  function doCrack(q: string) {
    if (!needJob()) return;
    const h = hostBy(q || w.connected?.ip || '');
    if (!h || !visible(h) || h.access !== 'login') return out('crack: no login service found there.', 'err');
    w.usedCrack = true;
    const cost = has('cracker') ? 14 : 28;
    addTrace(cost);
    out(`brute-forcing ${h.name}... 1,204 attempts... 3,880 attempts...${has('cracker') ? '  (faster cracker)' : ''}`, 'warn');
    if (h.id === 'gw') {
      out('lockout triggered after 5 failed attempts. gateway now blocking you for 10 min. (trace +${cost})', 'err');
      return;
    }
    w.authed.add(h.id);
    w.connected = h;
    s.jobPhase = 'inside';
    s.traceRate = insideRate();
    out(`cracked: ${h.user} / ${h.pass}   (that was LOUD. trace +${cost})`, 'ok');
    if (h.id === 'sign') objective('creds');
    writeLog(`3880 failed logins then success user=${h.user}`);
    syncMap();
  }

  function doTv(arg: string) {
    const h = w.connected;
    if (!h || h.id !== 'sign' || !w.authed.has('sign')) return out('tv: only works logged into signage-ctl.', 'err');
    if (arg.startsWith('list')) {
      out('lobby-tv   10.0.7.41  playing promo_loop.mp4\ncardio-tv  10.0.7.42  playing promo_loop.mp4');
      w.scannedSignage = true;
      syncMap();
      return;
    }
    const m = arg.match(/^set\s+"?(.+?)"?$/);
    if (!m) return out('usage: tv set "your message"', 'err');
    w.tvMsg = m[1].slice(0, 80);
    w.scannedSignage = true;
    s.flags = { ...s.flags, tvsHacked: true };
    out(`both displays now showing: "${w.tvMsg}"`, 'ok');
    out('(somewhere a guy on a treadmill just laughed)', 'sys');
    objective('tv');
    writeLog(`playlist changed by signage`);
    syncMap();
  }

  function doLogs() {
    const h = w.connected;
    if (!h) return out('connect to a host first.', 'err');
    if (h.access === 'login' && !w.authed.has(h.id)) return out('permission denied.', 'err');
    if (!s.log.length) return out('(no entries from your session)');
    out(s.log.map((l) => `  ${l}`).join('\n'), 'warn');
  }

  function doCleanup() {
    const h = w.connected;
    if (!h) return out('connect to a host first.', 'err');
    if (h.access === 'login' && !w.authed.has(h.id)) return out('permission denied.', 'err');
    if (w.mission) return out("nothing to wipe: you're on these boxes with the client's blessing. the culprit is the one who should worry about logs.", 'sys');
    if (h.id !== 'sign' && !(has('scrubber') && w.authed.has('sign'))) return out('nothing worth wiping here. the logs that matter are on signage-ctl.', 'warn');
    if (!w.roots.has(h.id)) return out('/var/log/auth.log is root-owned. escalate first: `sudo -i` (hint: the factory admin account).', 'err');
    const fs = w.fsCache[h.id] ??= buildFs(h);
    fs['/var/log/auth.log'] = { content: '', owner: 'root', perms: '-rw-r-----' };
    fs['/var/log/signage.log'] = { content: '', owner: 'root' };
    s.log = [];
    w.logsWiped = true;
    out('auth.log and signage.log truncated. your session never happened.', 'ok');
    objective('clean');
  }

  function doDisconnect() {
    if (!w.connected) return out('not connected.', 'warn');
    out(`closed session to ${w.connected.name}.`, 'sys');
    w.connected = null;
    s.traceRate = 0;
    if (s.activeJobId && !w.mission && w.tvMsg && s.objectives.find((o) => o.id === 'root')?.done) {
      finishJob();
    } else if (s.activeJobId) {
      s.jobPhase = 'recon';
    }
    syncMap();
  }

  // ---- on-site segment (first-person walk through the fictional gym) ----
  function onsite(event: 'start' | 'foundNote' | 'busted' | 'leave') {
    if (!s.activeJobId || s.jobPhase === 'burned' || s.jobPhase === 'paid') return;
    if (event === 'start') {
      s.flags = { ...s.flags, onsite: true };
      out('[on site] you lock the car and walk into neon gym like you belong there.', 'sys');
    } else if (event === 'foundNote') {
      if (w.readNotes) return;
      w.readNotes = true;
      w.foundOnsite = true;
      s.flags = { ...s.flags, foundCreds: true };
      out('[on site] sticky note on the front desk monitor:\n    signage-ctl   user: signage   pass: Pump1tUp!', 'ok');
      say({ from: 'model', text: "a password on a sticky note. classic. get back to the car and we'll use it on signage-ctl." });
    } else if (event === 'busted') {
      addTrace(20);
      s.flags = { ...s.flags, onsiteBusted: true };
      out('[on site] the front desk guy asked if you were a member. you left. he will remember your face. (trace +20)', 'err');
      say({ from: 'model', text: "you lingered. people notice people. work from the car now." });
    } else if (event === 'leave') {
      s.flags = { ...s.flags, onsite: false };
      out('[on site] back in the car. guest wifi still up.', 'sys');
    }
  }

  // ---- random events while you're inside a target --------------------
  function tickEvents(dt: number) {
    if (w.eventLeft > 0) {
      w.eventLeft -= dt;
      if (w.eventLeft <= 0) {
        w.traceMul = 1;
        s.event = null;
      }
      return;
    }
    w.eventCd -= dt;
    if (w.eventCd > 0) return;
    w.eventCd = 25 + Math.random() * 25;
    const roll = Math.random();
    if (roll < 0.4) {
      s.event = 'ADMIN ONLINE: someone just logged into their console. trace x2 for 10s.';
      w.traceMul = 2;
      w.eventLeft = 10;
      out('!! admin session detected on the target. keep your head down.', 'warn');
    } else if (roll < 0.7) {
      s.event = 'POWER FLICKER: their side browned out. session hiccup.';
      w.eventLeft = 4;
      addTrace(4);
      out('!! power flicker on their side. your session stuttered. (trace +4)', 'warn');
    } else {
      s.event = 'RIVAL PING: -r is poking at your relay.';
      w.eventLeft = 5;
      addTrace(6);
      say({ from: 'sys', text: 'unknown_sender: knock knock. -r' });
      out('!! someone pinged your relay from outside. (trace +6)', 'err');
    }
  }

  function simGhost(input: string) {
    const r = copilot(input) ?? sidekickReply(input, { state: s, w });
    for (const c of r.run) runCommand(c, true);
    if (r.trace) addTrace(r.trace);
    if (r.fakePass && !s.flags.ghostLied) { w.ghostSlips++; s.ghost = { ...s.ghost, slips: s.ghost.slips + 1 }; }
    if (r.fakePass) s.flags = { ...s.flags, ghostLied: true };
    const text = ghostText(s, r.text);
    const correction = r.why === 'reran with the right flags to check my own work.' ? correctionLead(s) : '';
    say({ from: 'model', text: correction + text, ran: r.run.length ? r.run : undefined, why: r.run.length ? r.why ?? whyFor(r.run) : undefined, explain: r.explain });
  }

  /** Short game-state summary for the real-model prompt. */
  function aiContext(): string {
    const h = w.connected;
    const ctx = shellCtx(true);
    const files = ctx ? Object.keys(ctx.fs).slice(0, 40) : [];
    const lines = [
      memoryContext(s.ghost),
      `job: ${s.activeJobId ?? 'none'} (${s.jobPhase}), trace ${Math.round(s.trace)}%`,
      `objectives: ${s.objectives.map((o) => `${o.done ? '[x]' : '[ ]'} ${o.text}`).join('; ') || 'none'}`,
      `you are on: ${h ? `${h.name} (${h.ip})${h.access === 'login' && !w.authed.has(h.id) ? ' NOT logged in' : ''}` : 'your relay box'}  cwd ${ctx?.cwd ?? '?'}`,
      `known hosts: ${!s.activeJobId ? 'none (no contract)' : w.hosts.filter((x) => x.id === 'gw' || visible(x)).map((x) => `${x.name} ${x.ip}`).join(', ') || 'none'}`,
      `files here: ${files.join(' ') || '(none or locked)'}`,
      ctx?.tables ? `sql tables here: ${Object.entries(ctx.tables).map(([k, v]) => `${k}(${Object.keys(v[0] ?? {}).join(',')})`).join(' ')}` : '',
      'last terminal lines:',
      ...s.terminal.slice(-12).map((l) => `  ${l.text}`),
    ];
    return lines.filter(Boolean).join('\n');
  }

  // ---- dispatch ------------------------------------------------------
  function dispatch(a: Action) {
    switch (a.type) {
      case 'term':
        if (a.input.trim()) s.stats = countCommand(s.stats, a.input);
        runCommand(a.input);
        break;
      case 'chat': {
        say({ from: 'you', text: a.input });
        if (s.activeJobId) w.askedGhost = true;
        simGhost(a.input);
        break;
      }
      case 'chatUser':
        say({ from: 'you', text: a.input });
        if (s.activeJobId) w.askedGhost = true;
        s.ai = { ...s.ai, requests: s.ai.requests + 1, pending: true };
        break;
      case 'ghostAI': {
        s.ai = { ...s.ai, pending: false, tokens: s.ai.tokens + Math.max(0, a.tokens | 0), model: a.model ?? s.ai.model };
        const ran: string[] = [];
        const rejected: string[] = [];
        for (const c of a.commands.slice(0, 4)) {
          if (aiAllowed(c)) { runCommand(c, true); ran.push(c); } else rejected.push(c);
        }
        say({ from: 'model', text: a.say || '(no words, just commands)', ran: ran.length ? ran : undefined, why: ran.length ? a.why || whyFor(ran) : undefined });
        if (rejected.length) say({ from: 'sys', text: `relay filter: blocked ${rejected.length} command${rejected.length > 1 ? 's that aren' : ' that isn'}'t in the toolkit: ${rejected.join(' ; ').slice(0, 160)}` });
        break;
      }
      case 'ghostFallback':
        s.ai = { ...s.ai, pending: false };
        if (s.chat.at(-1)?.from !== 'you' || s.chat.at(-1)?.text !== a.input) say({ from: 'you', text: a.input });
        say({ from: 'sys', text: `real model unavailable (${a.reason}). simulated ghost is answering.` });
        simGhost(a.input);
        break;
      case 'pcap':
        viewerOp(a.op, a.value);
        break;
      case 'setGhostMode':
        s.ai = { ...s.ai, mode: a.mode };
        break;
      case 'aiInfo':
        s.ai = { ...s.ai, configured: a.configured, model: a.model ?? s.ai.model, cap: a.cap ?? s.ai.cap };
        break;
      case 'takeJob':
        takeJob(a.id);
        break;
      case 'onsite':
        onsite(a.event);
        break;
      case 'garage':
        garageEvent(a.event, a.value);
        break;
      case 'buy':
        buy(a.id);
        break;
      case 'tick': {
        // play time + this job's run clock, kept quietly (no emit just for these)
        s.stats.playT += a.dt;
        if (s.activeJobId && ['briefed', 'recon', 'inside', 'exfil'].includes(s.jobPhase)) w.runT += a.dt;
        const nudged = stuckNudge(a.dt);
        if (webcamTimer > 0) {
          webcamTimer -= a.dt;
          if (webcamTimer <= 0) s.flags = { ...s.flags, webcam: false };
        }
        if (s.traceRate > 0 && s.jobPhase === 'inside') {
          const before = Math.floor(s.trace);
          const hadEvent = s.event;
          tickEvents(a.dt);
          s.trace = Math.min(100, s.trace + s.traceRate * w.traceMul * a.dt);
          if (hadEvent !== s.event) { if (s.trace >= 100) burn(); break; }
          if (s.trace >= 100) burn();
          else if (Math.floor(s.trace) === before && webcamTimer <= 0 && !nudged) return; // nothing visible changed
        } else if (webcamTimer <= 0 && !nudged) {
          return;
        }
        break;
      }
      case 'reset':
        s = { ...freshState(), ai: s.ai, resets: s.resets + 1 };
        w = freshInternal();
        webcamTimer = 0;
        break;
      case 'tutorial':
        s.flags = a.op === 'look' ? { ...s.flags, tutLooked: true } : a.op === 'skip' ? { ...s.flags, tutSkipped: true } : { ...s.flags, tutSkipped: false, tutDone: false };
        break;
      case 'load':
        s = { ...applySave(freshState(), a.save), ai: s.ai, resets: s.resets };
        savedNg = Object.fromEntries(INVESTIGATIONS.filter((m) => m.ngPlus && (a.save.forum[m.id] === 'done' || (a.save.forum[m.id] === 'taken' && a.save.job?.id === m.id))).map((m) => [m.id, a.save.forum[m.id] as 'done' | 'taken']));
        w = freshInternal();
        webcamTimer = 0;
        unlockPosts(true); // gates may have moved since the save was written
        w.relay = rebuildRelay(null);
        if (a.save.job && !restoreJob(a.save.job)) s.forum = s.forum.map((p) => (p.id === a.save.job!.id && p.status === 'taken' ? { ...p, status: 'open' } : p));
        else if (!a.save.job && s.forum.some((p) => p.status === 'open' && a.save.forum[p.id] === 'taken')) out('[save] the contract you got burned on is back on the board.', 'sys');
        break;
    }
    if (s.trace >= 100 && s.jobPhase !== 'burned' && s.jobPhase !== 'paid') burn();
    emit();
  }

  return {
    getState: () => s,
    dispatch,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    _internal: () => w,
    aiContext,
    jobSnapshot,
  };
}
