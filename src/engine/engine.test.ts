import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';

const term = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'chat', input });

describe('neon gym job', () => {
  it('quiet route by hand pays out with a clean debrief', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect 10.0.7.12');
    term(e, 'cat notes.txt');
    term(e, 'connect signage-ctl');
    term(e, 'login signage Pump1tUp!');
    term(e, 'tv set "hello 6pm crowd"');
    term(e, 'login admin admin');
    term(e, 'sudo -i');
    term(e, 'cat /root/flag.txt');
    term(e, 'cleanup');
    term(e, 'disconnect');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(0.362);
    expect(s.objectives.every((o) => o.done)).toBe(true);
    expect(s.debrief?.find((d) => d.topic === 'Covering tracks')?.good).toBe(true);
    expect(s.trace).toBeLessThan(30);
  });

  it('ghost can do the whole job from chat', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    chat(e, 'scan the network');
    chat(e, 'check the front desk files for creds');
    chat(e, 'log into the signage box');
    chat(e, 'put "LEG DAY IS MANDATORY" on the tvs');
    term(e, 'login admin admin');
    term(e, 'sudo -i');
    term(e, 'cat /root/flag.txt');
    chat(e, 'wipe our logs');
    chat(e, 'disconnect');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.flags.tvsHacked).toBe(true);
  });

  it('vague ask makes ghost use the loud tool', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    chat(e, 'scan');
    const before = e.getState().trace;
    chat(e, 'hack it');
    expect(e.getState().trace).toBeGreaterThan(before + 20);
  });

  it('trace fills while inside and burns you', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect frontdesk-pc');
    for (let i = 0; i < 5000; i++) e.dispatch({ type: 'tick', dt: 0.1 });
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().debrief).not.toBeNull();
  });

  it('on-site route: finding the sticky note unlocks the signage login', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    e.dispatch({ type: 'onsite', event: 'start' });
    e.dispatch({ type: 'onsite', event: 'foundNote' });
    e.dispatch({ type: 'onsite', event: 'leave' });
    expect(e.getState().flags.foundCreds).toBe(true);
    chat(e, 'log into the signage box');
    term(e, 'scan');
    chat(e, 'log into the signage box');
    term(e, 'tv set "on site"');
    term(e, 'login admin admin');
    term(e, 'sudo -i');
    term(e, 'cat /root/flag.txt');
    term(e, 'cleanup');
    term(e, 'disconnect');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.debrief?.find((d) => d.topic === 'Credentials')?.whatHappened).toContain('sticky note');
  });
});
