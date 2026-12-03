import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { markDone } from '../testkit';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const lastLines = (e: E, n = 40) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');

function start(): E {
  const e = createEngine();
  e.getState().rep = 12;
  markDone(e, 'neon-gym', 'arcade-kingpin', 'moondaddy', 'dead-air');
  e.dispatch({ type: 'term', input: 'gig' });
  e.dispatch({ type: 'term', input: `solve ${e.getState().gig!.plain}` });
  e.dispatch({ type: 'takeJob', id: 'festival-glitch' });
  expect(e.getState().activeJobId).toBe('festival-glitch');
  return e;
}

describe('mission 5: festival glitch', () => {
  it('is in the story chain after dead air and locked before it', () => {
    const e = createEngine();
    e.getState().rep = 20;
    markDone(e, 'neon-gym', 'arcade-kingpin', 'moondaddy');
    const post = e.getState().forum.find((p) => p.id === 'festival-glitch')!;
    expect(post.status).toBe('locked');
    markDone(e, 'dead-air');
    e.dispatch({ type: 'term', input: 'gig' });
    e.dispatch({ type: 'term', input: `solve ${e.getState().gig!.plain}` });
    expect(e.getState().forum.find((p) => p.id === 'festival-glitch')!.status).toBe('open');
  });

  it('win: gobuster, default creds, DROP scene, confirm on the bridge, root, accuse paul', () => {
    const e = start();
    term(e, 'scan');
    term(e, 'gobuster dir -u http://10.13.5.20:8080/ -w wordlists/common.txt');
    expect(lastLines(e)).toMatch(/\/admin/);
    term(e, 'curl -s -u admin:admin http://10.13.5.20:8080/admin');
    expect(lastLines(e)).toContain('scene desk');
    term(e, 'curl -s -u admin:admin -d "scene=DROP" http://10.13.5.20:8080/api/scene');
    expect(e.getState().objectives.find((o) => o.id === 'scene')!.done).toBe(true);
    term(e, 'curl -s http://10.13.5.21/');
    expect(lastLines(e)).toContain('warm wash + haze');
    expect(e.getState().objectives.find((o) => o.id === 'confirm')!.done).toBe(true);
    term(e, 'ssh root@10.13.5.20');
    term(e, 'root');
    term(e, 'cat /root/flag.txt');
    expect(lastLines(e)).toContain('UNDERCITY{default_creds_on_stage_gear}');
    const before = e.getState().xmr;
    term(e, 'accuse paul');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(before + 0.8);
    expect(s.objectives.every((o) => o.done)).toBe(true);
  });

  it('a bad scene is rejected and the bridge still shows the test scene', () => {
    const e = start();
    term(e, 'scan');
    term(e, 'curl -s -u admin:admin -d "scene=NOPE" http://10.13.5.20:8080/api/scene');
    expect(lastLines(e)).toContain('unknown scene');
    term(e, 'curl -s http://10.13.5.21/');
    expect(lastLines(e)).toContain('full white, no haze');
  });

  it('blaming the rig does not close it', () => {
    const e = start();
    term(e, 'accuse rig');
    expect(e.getState().jobPhase).toBe('burned');
  });
});
