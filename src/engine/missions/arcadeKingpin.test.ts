import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { KEV_AUTH } from './arcadeKingpin';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: E, input: string) => e.dispatch({ type: 'chat', input });
const lastLines = (e: E, n = 30) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');

function finishGym(e: E) {
  e.dispatch({ type: 'takeJob', id: 'neon-gym' });
  for (const c of ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect']) term(e, c);
}
function start(): E {
  const e = createEngine();
  finishGym(e);
  expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open'); // unlocked by rep
  e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
  expect(e.getState().activeJobId).toBe('arcade-kingpin');
  return e;
}

describe('mission 2: arcade kingpin', () => {
  it('is locked until you have rep', () => {
    const e = createEngine();
    expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('locked');
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    expect(e.getState().activeJobId).toBeNull();
  });

  it('win by hand: sort the log, query the table, grep the api log, decode the auth, accuse kev', () => {
    const e = start();
    term(e, 'cd cases/arcade-kingpin');
    term(e, 'sort -k 5 -n -r scores.log | head -n 6');
    expect(lastLines(e)).toContain('[evidence] KNG only scores around 3am');
    term(e, 'connect palace-office');
    term(e, 'login carla Muncher4Life');
    term(e, `sql "SELECT initials, score, hour, coins, source FROM scores WHERE initials = 'KNG'"`);
    expect(lastLines(e)).toContain("[evidence] every KNG row in the database came from source 'admin-api'");
    term(e, 'grep KNG /var/log/leaderboard/admin-api.log | head -n 2');
    expect(lastLines(e)).toContain('all come from 10.0.42.23');
    term(e, "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d");
    expect(lastLines(e)).toContain('kev:arcadeking!');
    expect(lastLines(e)).toContain('[evidence] the auth header decodes');
    term(e, 'sudo -i');
    term(e, 'cat /root/flag.txt');
    const before = e.getState().xmr;
    term(e, 'accuse kev');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(before + 0.6);
    expect(s.forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('done');
    expect(s.objectives.every((o) => o.done)).toBe(true);
    expect(s.debrief!.map((d) => d.topic)).toEqual(expect.arrayContaining(['Audit logs', 'Basic auth is not encryption', 'Data integrity']));
    expect(s.trace).toBeLessThan(100);
  });

  it('ghost triages the log (with its usual slip) and decodes the auth token', () => {
    const e = start();
    chat(e, 'find the weird rows in the score log');
    expect(e.getState().chat.filter((m) => m.from === 'model').at(-1)!.ran!.some((c) => c.includes('uniq -c'))).toBe(true);
    expect(lastLines(e, 80)).toContain('[evidence] KNG only scores');
    chat(e, `decode ${KEV_AUTH}`);
    expect(e.getState().chat.filter((m) => m.from === 'model').at(-1)!.text).toContain('kev:arcadeking!');
  });

  it('accusing without proof does not close the case', () => {
    const e = start();
    term(e, 'accuse kev');
    expect(e.getState().jobPhase).not.toBe('paid');
    expect(lastLines(e)).toContain('without proof');
  });

  it('sqlmap finds the injectable scores parameter and dumps the source column', () => {
    const e = start();
    term(e, 'connect palace-office');
    term(e, 'login carla Muncher4Life');
    term(e, 'sqlmap -u "http://10.0.42.10:8080/api/scores?initials=KNG"');
    expect(lastLines(e)).toContain('is vulnerable');
    term(e, 'sqlmap -u "http://10.0.42.10:8080/api/scores?initials=KNG" --dump');
    expect(lastLines(e)).toContain('admin-api');
    expect(lastLines(e)).toContain('[evidence] every KNG row in the database came from source');
  });

  it('fail: blaming dmitri (the IP owner) blows the case', () => {
    const e = start();
    term(e, 'connect palace-office');
    term(e, 'login carla Muncher4Life');
    term(e, 'grep 10.0.42.23 /var/lib/dhcp/leases.txt');
    term(e, 'accuse dmitri');
    const s = e.getState();
    expect(s.jobPhase).toBe('burned');
    expect(s.flags.caseBlown).toBe(true);
    expect(s.debrief!.find((d) => d.topic === 'Devices are not people')!.good).toBe(false);
    term(e, 'retry');
    expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open');
  });

  it('fail: kev notices you (trace hits 100)', () => {
    const e = start();
    term(e, 'connect palace-office');
    term(e, 'login carla Muncher4Life');
    term(e, 'cat /var/log/leaderboard/admin-api.log'); // loud
    expect(e.getState().trace).toBeGreaterThan(4);
    for (let i = 0; i < 3000 && e.getState().jobPhase !== 'burned'; i++) e.dispatch({ type: 'tick', dt: 0.1 });
    expect(e.getState().jobPhase).toBe('burned');
    expect(lastLines(e)).toContain('server-monitor app pinged him');
    expect(e.getState().debrief!.some((d) => d.topic === 'Stay quiet')).toBe(true);
  });
});
