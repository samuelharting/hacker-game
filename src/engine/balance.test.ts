// Balance: play the campaign jobs at a human pace (ticks between commands, random
// events pinned) and check the trace curve is tense but fair. Retune here, not by feel alone.
import { describe, expect, it, vi } from 'vitest';
import { markDone } from './testkit';
import { BIO_B64, SCAM_WALLET, SHARED_HASH } from './missions/moonDaddy';
import { SOURCE_AUTH } from './missions/deadAir';
import { FRAME_HASH } from './missions/whoSetYouUp';
import { GARAGE_CODE, GARAGE_ID, GARAGE_NOTES, GARAGE_SPOT_TRACE, GARAGE_WRONG_TRACE } from './missions/garage';
import { INVESTIGATIONS } from './missions';
import { createEngine, INSIDE_RATE } from './engine';

type E = ReturnType<typeof createEngine>;
/** a terminal line, or a raw action for steps that are clicks (pcap follow) */
type Step = string | ((e: E) => void);
const follow = (re: RegExp, re2: RegExp): Step => (e) => {
  const p = e.getState().pcap!.packets.find((x) => re.test(x.info) && re2.test(x.info))!;
  e.dispatch({ type: 'pcap', op: 'follow', value: p.stream });
};
const GYM = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect'];
const ARCADE = ['cat cases/arcade-kingpin/brief.txt', 'grep KNG cases/arcade-kingpin/scores.log', 'scan', 'connect palace-office', 'login carla Muncher4Life', 'ls', `sql "SELECT * FROM scores WHERE initials = 'KNG'"`, 'ls /var/log/leaderboard', 'grep KNG /var/log/leaderboard/admin-api.log', "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d", 'accuse kev'];
const MOON = ['cd cases/moondaddy', 'ls', 'cat profiles.txt', `echo ${BIO_B64} | base64 -d`, `grep ${SCAM_WALLET} profiles.txt`, 'scan', 'connect undercity-mod', 'login modbot BanHammer!', 'ls', `sql "SELECT handle, last_ip FROM users WHERE pw_hash = '${SHARED_HASH}'"`, 'disconnect', `crack ${SHARED_HASH} crypto-words.txt`, 'accuse grandpa_gains'];
const DEAD_AIR: Step[] = ['cat cases/dead-air/brief.txt', 'pcap read cases/dead-air/midnight.pcap', follow(/Polka Uprising/, /SOURCE/), `echo ${SOURCE_AUTH} | base64 -d`, 'scan', 'connect kzap-automation', 'login static NightOwl99', 'ls /srv/playout/backup', 'grep hex /srv/playout/backup/streamcast.conf.bak | cut -d= -f2 | xxd -r -p', 'grep 10.99.1.77 /var/log/auth.log', 'disconnect', 'accuse ivy'];
const FINALE: Step[] = ['cat cases/who-set-you-up/brief.txt', 'grep legday cases/who-set-you-up/relay-auth.log', 'pcap read cases/who-set-you-up/busstop.pcap', follow(/playlist/, /./), `crack ${FRAME_HASH} wordlists/board-handles.txt`, 'scan', 'connect board-db', 'login mod_ro readonly42', `sql "SELECT * FROM payments WHERE to_handle = 'task_force_tipline'"`, 'disconnect', 'accuse leglday_larry', 'expose'];
const BEFORE_DEAD = ['neon-gym', 'arcade-kingpin', 'moondaddy'];
const GARAGE: Step[] = [
  (e) => e.dispatch({ type: 'garage', event: 'start' }),
  ...GARAGE_NOTES.map((n): Step => (e) => e.dispatch({ type: 'garage', event: 'note', value: n.id })),
  (e) => e.dispatch({ type: 'garage', event: 'code', value: GARAGE_CODE }),
  (e) => e.dispatch({ type: 'garage', event: 'leave' }),
];
const JOBS: Record<string, { done: string[]; rep: number; cmds: readonly Step[] }> = {
  'neon-gym': { done: [], rep: 0, cmds: GYM },
  'arcade-kingpin': { done: ['neon-gym'], rep: 3, cmds: ARCADE },
  moondaddy: { done: ['neon-gym', 'arcade-kingpin'], rep: 6, cmds: MOON },
  'dead-air': { done: BEFORE_DEAD, rep: 9, cmds: DEAD_AIR },
  'parking-garage': { done: [...BEFORE_DEAD, 'dead-air'], rep: 12, cmds: GARAGE },
  'who-set-you-up': { done: [...BEFORE_DEAD, 'dead-air', 'parking-garage'], rep: 15, cmds: FINALE },
};
type Job = keyof typeof JOBS;

/** seconds of thinking before every command; random events pinned to `rnd` */
function play(id: Job, secs: number, rnd = 0.5, relay = false): { phase: string; trace: number } {
  vi.spyOn(Math, 'random').mockReturnValue(rnd);
  try {
    const j = JOBS[id];
    const e: E = createEngine();
    e.getState().rep = j.rep;
    markDone(e, ...j.done);
    e.dispatch({ type: 'term', input: 'gig' });
    e.dispatch({ type: 'term', input: `solve ${e.getState().gig!.plain}` });
    if (relay) {
      e.getState().xmr = 5;
      e.dispatch({ type: 'buy', id: 'relay' });
      expect(e.getState().upgrades).toContain('relay');
    }
    e.dispatch({ type: 'takeJob', id });
    expect(e.getState().activeJobId, id).toBe(id);
    for (const c of j.cmds) {
      for (let t = 0; t < secs; t += 0.5) e.dispatch({ type: 'tick', dt: 0.5 });
      if (typeof c === 'string') e.dispatch({ type: 'term', input: c });
      else c(e);
    }
    return { phase: e.getState().jobPhase, trace: e.getState().trace };
  } finally {
    vi.restoreAllMocks();
  }
}

const EARLY: Job[] = ['neon-gym', 'arcade-kingpin', 'moondaddy'];
const LATE: Job[] = ['dead-air', 'who-set-you-up'];

describe('balance: first three jobs at human pace', () => {
  it('a steady ~20 s per command clears all three, with real pressure', () => {
    for (const rnd of [0.1, 0.5, 0.9]) {
      for (const id of EARLY) {
        const r = play(id, 20, rnd);
        expect(r.phase, `${id} rnd ${rnd}`).toBe('paid');
        expect(r.trace, `${id} rnd ${rnd}`).toBeGreaterThan(50);
        expect(r.trace, `${id} rnd ${rnd}`).toBeLessThan(90);
      }
    }
  });
  it('the first job forgives a slow tutorial pace (25 s per command)', () => {
    for (const rnd of [0.1, 0.5, 0.9]) expect(play('neon-gym', 25, rnd).phase).toBe('paid');
  });
  it('fast and focused stays comfortable but never trivial', () => {
    for (const id of [...EARLY, ...LATE]) {
      const r = play(id, 8);
      expect(r.phase, id).toBe('paid');
      expect(r.trace, id).toBeGreaterThan(20);
      expect(r.trace, id).toBeLessThan(50);
    }
  });
  it('dawdling on later jobs gets you burned (40 s per command)', () => {
    for (const id of ['arcade-kingpin', 'moondaddy', ...LATE] as Job[]) expect(play(id, 40).phase, id).toBe('burned');
  });
});

describe('balance: late jobs reward gear', () => {
  it('with the relay (bought by then), ~20 s per command clears dead air and the finale with pressure', () => {
    for (const rnd of [0.1, 0.5, 0.9]) {
      for (const id of LATE) {
        const r = play(id, 20, rnd, true);
        expect(r.phase, `${id} rnd ${rnd}`).toBe('paid');
        expect(r.trace, `${id} rnd ${rnd}`).toBeGreaterThan(45);
        expect(r.trace, `${id} rnd ${rnd}`).toBeLessThan(90);
      }
    }
  });
  it('benchmarks each job at 20 s per step without the relay, with tighter late-job target bands', () => {
    const bands: Record<string, readonly [number, number]> = {
      'neon-gym': [55, 90],
      'arcade-kingpin': [55, 90],
      moondaddy: [55, 90],
      'dead-air': [80, 85],
      'parking-garage': [0, 0], // on foot: suspicion comes from mistakes, not elapsed time
      'who-set-you-up': [75, 80],
    };
    for (const id of Object.keys(JOBS)) {
      const r = play(id, 20, 0.5);
      expect(r.phase, id).toBe('paid');
      expect(r.trace, id).toBeGreaterThanOrEqual(bands[id][0]);
      expect(r.trace, id).toBeLessThanOrEqual(bands[id][1]);
      console.info(`[balance] ${id}: ${r.trace.toFixed(1)}% (20 s/step, no relay, random=0.5)`);
    }
  });
  it('dead air punishes a slow pace that moondaddy forgave (25 s per command, no relay)', () => {
    expect(play('moondaddy', 25).phase).toBe('paid');
    expect(play('dead-air', 25).phase).toBe('burned');
  });
});

describe('balance: difficulty rises across the campaign', () => {
  it('trace per second inside goes up job by job, in board order', () => {
    // campaign order comes from the board's `after` chain, not a hand-written list
    const forum = createEngine().getState().forum;
    const order: string[] = [];
    while (order.length < forum.length) {
      const next = forum.find((p) => !order.includes(p.id) && (p.after ?? []).every((a) => order.includes(a)));
      if (!next) break;
      order.push(next.id);
    }
    expect(order).toEqual(['neon-gym', 'arcade-kingpin', 'moondaddy', 'dead-air', 'festival-glitch', 'parking-garage', 'who-set-you-up']);
    const rate = (id: string) => (id === 'neon-gym' ? INSIDE_RATE : INVESTIGATIONS.find((m) => m.id === id)?.traceInside);
    // the garage is on foot: no network trace, suspicion comes from mistakes (checked below)
    const rates = order.filter((id) => id !== GARAGE_ID).map((id) => [id, rate(id)!] as const);
    for (let i = 1; i < rates.length; i++) expect(rates[i][1], `${rates[i][0]} vs ${rates[i - 1][0]}`).toBeGreaterThan(rates[i - 1][1]);
  });
  it('the garage forgives fewer mistakes than any network job before it', () => {
    // network jobs: a failed login costs 8, so ~12 slips before a burn from zero. the garage: the third flashlight catch
    const catches = Math.ceil(100 / GARAGE_SPOT_TRACE);
    expect(catches).toBe(3);
    expect(Math.ceil(100 / GARAGE_WRONG_TRACE)).toBeLessThan(Math.ceil(100 / 8));
  });
});

describe('stuck nudge', () => {
  it('ghost offers the current hint once after a quiet stretch, sooner on the first job', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    const n = () => e.getState().chat.filter((m) => m.from === 'model' && m.text.startsWith('stuck?')).length;
    for (let t = 0; t < 40; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(0);
    for (let t = 0; t < 10; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(1);
    expect(e.getState().chat.at(-1)!.text).toContain('scan');
    for (let t = 0; t < 120; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(1); // once per stage
    e.dispatch({ type: 'term', input: 'scan' }); // progress resets the clock
    for (let t = 0; t < 50; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(n()).toBe(2);
    expect(e.getState().chat.at(-1)!.text).toContain('front desk');
  });
  it('stays quiet between contracts', () => {
    const e = createEngine();
    for (let t = 0; t < 300; t++) e.dispatch({ type: 'tick', dt: 1 });
    expect(e.getState().chat.filter((m) => m.text.startsWith('stuck?'))).toHaveLength(0);
  });
});
