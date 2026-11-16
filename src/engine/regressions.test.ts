import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: E, input: string) => e.dispatch({ type: 'chat', input });
const ghost = (e: E) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;
const gym = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'cleanup', 'disconnect'];

function arcadeWon(): E {
  const e = createEngine();
  e.dispatch({ type: 'takeJob', id: 'neon-gym' });
  gym.forEach((c) => term(e, c));
  e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
  for (const c of ['grep KNG cases/arcade-kingpin/scores.log', 'connect palace-office', 'login carla Muncher4Life', `sql "SELECT * FROM scores WHERE initials = 'KNG'"`, "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d", 'accuse kev']) term(e, c);
  expect(e.getState().jobPhase).toBe('paid');
  return e;
}

describe('regressions', () => {
  it('a paid gym contract cannot be re-paid by reconnecting', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => term(e, c));
    const { xmr, rep } = e.getState();
    term(e, 'connect signage-ctl');
    term(e, 'disconnect');
    expect(e.getState().xmr).toBe(xmr);
    expect(e.getState().rep).toBe(rep);
    expect(e.getState().jobPhase).toBe('paid');
  });
  it('a closed investigation cannot be re-paid', () => {
    const e = arcadeWon();
    const { xmr, rep } = e.getState();
    term(e, 'connect palace-office');
    term(e, 'accuse kev');
    expect(e.getState().xmr).toBe(xmr);
    expect(e.getState().rep).toBe(rep);
  });
  it('ghost keywords match whole words only', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect 10.0.7.12');
    term(e, 'cat notes.txt');
    chat(e, 'log into the signage account');
    expect(ghost(e).ran).toEqual(expect.arrayContaining(['login signage Pump1tUp!']));
    const m = arcadeWon();
    m.dispatch({ type: 'takeJob', id: 'neon-gym' }); // no-op: gym is done
    const e2 = createEngine();
    e2.getState().rep = 3;
    term(e2, 'gig');
    term(e2, `solve ${e2.getState().gig!.plain}`);
    e2.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    chat(e2, 'who are the suspects?');
    expect(ghost(e2).text).not.toContain('which file');
    chat(e2, 'who did it');
    expect(ghost(e2).text).toContain('accuse <name>');
  });
  it('closing a case gives the right CRT back to the board', () => {
    const e = arcadeWon();
    expect(e.getState().pcap).toBeNull();
  });
  it('a burned contract goes back on the board when you take another one', () => {
    const e = createEngine();
    e.getState().rep = 6;
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    term(e, 'accuse dmitri');
    expect(e.getState().jobPhase).toBe('burned');
    e.dispatch({ type: 'takeJob', id: 'moondaddy' });
    expect(e.getState().activeJobId).toBe('moondaddy');
    expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open');
  });
});
