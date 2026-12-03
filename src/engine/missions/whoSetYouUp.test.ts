import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { FRAME_HASH, FRAME_PW } from './whoSetYouUp';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const lastLines = (e: E, n = 30) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');

function start(): E {
  const e = createEngine();
  const st = e.getState();
  st.rep = 15;
  st.forum = st.forum.map((p) => (p.id === 'who-set-you-up' ? p : { ...p, status: 'done' })); // every other contract finished
  term(e, 'gig');
  term(e, `solve ${e.getState().gig!.plain}`);
  expect(e.getState().forum.find((p) => p.id === 'who-set-you-up')!.status).toBe('open');
  e.dispatch({ type: 'takeJob', id: 'who-set-you-up' });
  return e;
}

/** the full investigation, ending at the choice */
function solved(): E {
  const e = start();
  term(e, 'grep legday cases/who-set-you-up/relay-auth.log');
  expect(lastLines(e)).toContain('[evidence] the 02:11 login');
  term(e, 'pcap read cases/who-set-you-up/busstop.pcap');
  const upload = e.getState().pcap!.packets.find((p) => /playlist/.test(p.info))!;
  e.dispatch({ type: 'pcap', op: 'follow', value: upload.stream });
  expect(lastLines(e)).toContain('LegDayUploader/0.3');
  term(e, `hashid ${FRAME_HASH}`);
  term(e, `crack ${FRAME_HASH} wordlists/rockyou-lite.txt`);
  expect(lastLines(e, 4)).toContain('not in this list');
  term(e, `crack ${FRAME_HASH} wordlists/board-handles.txt`);
  expect(lastLines(e)).toContain(`: ${FRAME_PW}`);
  term(e, 'connect board-db');
  term(e, 'login mod_ro readonly42');
  term(e, `sql "SELECT * FROM payments WHERE to_handle = 'task_force_tipline'"`);
  expect(lastLines(e)).toContain('[evidence] payment 4471');
  term(e, 'sudo -i');
  term(e, 'cat /root/flag.txt');
  term(e, 'ssh busadmin@172.20.4.10');
  term(e, FRAME_PW);
  term(e, 'curl -s -u busadmin:legday4life -d "slide=PAY YOUR GYM DUES. -n0body" http://172.20.4.10:80/api/playlist');
  expect(lastLines(e)).toContain('"updated":214');
  term(e, 'accuse leglday_larry');
  expect(e.getState().flags.chooseEnding).toBe(true);
  expect(e.getState().jobPhase).toBe('exfil');
  return e;
}

describe('mission 7: who set you up', () => {
  it('stays locked until every other contract is done, even with enough rep', () => {
    const e = createEngine();
    e.getState().rep = 30;
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    expect(e.getState().forum.find((p) => p.id === 'who-set-you-up')!.status).toBe('locked');
    expect(e.getState().forum.at(-1)!.id).toBe('who-set-you-up');
  });

  it('endings are not available before the case is solved', () => {
    const e = start();
    term(e, 'expose');
    expect(e.getState().ending).toBeNull();
    expect(lastLines(e, 2)).toContain('command not found');
  });

  it('accusing without the four core pieces is refused', () => {
    const e = start();
    term(e, 'grep legday cases/who-set-you-up/relay-auth.log');
    term(e, 'accuse leglday_larry');
    expect(e.getState().flags.chooseEnding).toBeFalsy();
    expect(lastLines(e, 2)).toContain('missing');
  });

  it('ending: expose pays, maxes rep, and closes the case', () => {
    const e = solved();
    const xmr = e.getState().xmr;
    term(e, 'expose');
    const s = e.getState();
    expect(s.ending).toBe('expose');
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(xmr + 2);
    expect(s.rep).toBeGreaterThanOrEqual(20);
    expect(s.debrief!.map((d) => d.topic)).toEqual(expect.arrayContaining(['Timeline', 'Attribution', 'Ending: Expose']));
    expect(s.debrief!.every((d) => d.good)).toBe(true);
  });

  it('ending: go dark pays nothing and empties the room', () => {
    const e = solved();
    const xmr = e.getState().xmr;
    term(e, 'go dark');
    const s = e.getState();
    expect(s.ending).toBe('dark');
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(xmr);
    expect(s.debrief!.find((d) => d.topic === 'Ending: Go dark')).toBeTruthy();
    term(e, 'flip'); // choice is final
    expect(e.getState().ending).toBe('dark');
  });

  it('ending: flip pays a paycheck and hooks the new game+', () => {
    const e = solved();
    term(e, 'flip');
    const s = e.getState();
    expect(s.ending).toBe('flip');
    expect(s.jobPhase).toBe('paid');
    expect(lastLines(e)).toContain('new kid in the parking lot');
    term(e, 'reset');
    expect(e.getState().ending).toBeNull();
  });

  it('fail: blaming the mods (whose key failed) blows it', () => {
    const e = start();
    term(e, 'accuse the_undercity_mods');
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().debrief!.find((d) => d.topic === 'Attribution')!.good).toBe(false);
  });

  it('dumping the whole payments table gets noticed', () => {
    const e = start();
    term(e, 'connect board-db');
    term(e, 'login mod_ro readonly42');
    const t0 = e.getState().trace;
    term(e, 'sql "SELECT * FROM payments"');
    expect(e.getState().trace - t0).toBeGreaterThanOrEqual(4);
  });

  it('the ending choice cannot leak: re-accusing is refused, burn + retry clears it', () => {
    const e = solved();
    term(e, 'accuse leglday_larry');
    expect(e.getState().objectives.filter((o) => o.id === 'ending')).toHaveLength(1);
    term(e, 'accuse coin_op_carla');
    expect(e.getState().jobPhase).toBe('exfil'); // refused, still choosing
    const f = start();
    term(f, 'accuse coin_op_carla');
    expect(f.getState().jobPhase).toBe('burned');
    term(f, 'retry');
    f.dispatch({ type: 'takeJob', id: 'who-set-you-up' });
    term(f, 'expose');
    expect(f.getState().ending).toBeNull();
    expect(f.getState().flags.chooseEnding).toBeFalsy();
  });
});

describe('new game+ hook', () => {
  it('flip puts the blue-team gym case on the board; expose and go dark do not', () => {
    const f = solved();
    term(f, 'flip');
    const post = f.getState().forum.find((p) => p.id === 'blue-gym');
    expect(post?.status).toBe('open');
    expect(f.getState().chat.some((m) => /new game\+ unlocked/.test(m.text))).toBe(true);
    f.dispatch({ type: 'takeJob', id: 'blue-gym' });
    expect(f.getState().activeJobId).toBe('blue-gym');
    for (const end of ['expose', 'go dark']) {
      const e = solved();
      term(e, end);
      expect(e.getState().forum.some((p) => p.id === 'blue-gym'), end).toBe(false);
    }
  });
});
