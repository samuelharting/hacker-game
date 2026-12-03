import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { markDone } from '../testkit';
import { SOURCE_AUTH, SOURCE_PW } from './deadAir';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: E, input: string) => e.dispatch({ type: 'chat', input });
const lastLines = (e: E, n = 30) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');
const ghost = (e: E) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;

function start(): E {
  const e = createEngine();
  e.getState().rep = 9;
  markDone(e, 'neon-gym', 'arcade-kingpin', 'moondaddy');
  term(e, 'gig');
  term(e, `solve ${e.getState().gig!.plain}`);
  expect(e.getState().forum.find((p) => p.id === 'dead-air')!.status).toBe('open');
  e.dispatch({ type: 'takeJob', id: 'dead-air' });
  expect(e.getState().activeJobId).toBe('dead-air');
  return e;
}

describe('mission 4: dead air', () => {
  it('win: follow the rogue stream in the viewer, decode the hex backup, find the login, accuse ivy', () => {
    const e = start();
    term(e, 'pcap read cases/dead-air/midnight.pcap');
    const v = e.getState().pcap!;
    expect(v.packets.length).toBeGreaterThan(15);
    term(e, 'pcap filter ip.src == 10.99.1.77 && http');
    const rogue = v.packets.find((p) => /Polka Uprising/.test(p.info) && /SOURCE/.test(p.info))!;
    e.dispatch({ type: 'pcap', op: 'follow', value: rogue.stream });
    expect(lastLines(e)).toContain('[evidence] at 00:00:01 a second SOURCE');
    term(e, `echo ${SOURCE_AUTH} | base64 -d`);
    expect(lastLines(e)).toContain(`source:${SOURCE_PW}`);
    term(e, 'connect kzap-automation');
    term(e, 'login static NightOwl99');
    term(e, "find /srv -name '*.bak'");
    term(e, 'grep hex /srv/playout/backup/streamcast.conf.bak | cut -d= -f2 | xxd -r -p');
    expect(lastLines(e)).toContain('[evidence] a world-readable backup');
    term(e, 'grep 10.99.1.77 /var/log/auth.log');
    expect(lastLines(e)).toContain('[evidence] ivy (fired oct 31');
    term(e, 'exploit CVE-2024-6387');
    term(e, 'cat /root/flag.txt');
    const before = e.getState().xmr;
    term(e, 'accuse ivy');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(before + 1.2);
    expect(s.debrief!.map((d) => d.topic)).toEqual(expect.arrayContaining(['Secrets in configs', 'Offboarding', 'Packet analysis']));
    expect(s.debrief!.every((d) => d.topic === 'Check your AI' || d.good)).toBe(true);
  });

  it('ghost opens the capture with too narrow a port filter, then fixes it', () => {
    const e = start();
    chat(e, 'check the capture for creds');
    expect(ghost(e).ran).toContain('pcap filter tcp.port == 80');
    expect(ghost(e).text).toContain('no creds');
    chat(e, 'are you sure? the stream runs on 8000');
    expect(ghost(e).ran!.some((c) => c.includes('Authorization'))).toBe(true);
    expect(e.getState().pcap!.follow).not.toBeNull();
  });

  it('fail: blaming chuck (who leaked the key) blows the case', () => {
    const e = start();
    term(e, 'accuse chuck');
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().debrief!.find((d) => d.topic === 'Negligent vs malicious')!.good).toBe(false);
  });

  it('fail: noisy digging on the box ivy is logged into burns you', () => {
    const e = start();
    term(e, 'connect kzap-automation');
    term(e, 'login static NightOwl99');
    const t0 = e.getState().trace;
    term(e, 'find /');
    expect(e.getState().trace - t0).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 4000 && e.getState().jobPhase !== 'burned'; i++) e.dispatch({ type: 'tick', dt: 0.1 });
    expect(e.getState().jobPhase).toBe('burned');
    expect(lastLines(e)).toContain('ivy saw your session');
  });
});
