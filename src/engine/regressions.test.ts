import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { markDone } from './testkit';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: E, input: string) => e.dispatch({ type: 'chat', input });
const ghost = (e: E) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;
const gym = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect'];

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
    markDone(e2, 'neon-gym');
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
    markDone(e, 'neon-gym');
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    term(e, 'accuse dmitri');
    expect(e.getState().jobPhase).toBe('burned');
    e.getState().forum.find((p) => p.id === 'moondaddy')!.status = 'open'; // fixture: some other open contract
    e.dispatch({ type: 'takeJob', id: 'moondaddy' });
    expect(e.getState().activeJobId).toBe('moondaddy');
    expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open');
  });
  it('a burned contract never counts as done for the finale unlock', () => {
    const e = createEngine();
    const st = e.getState();
    st.rep = 30;
    // every contract but the garage is finished; the garage gets burned
    st.forum = st.forum.map((p) => (p.id === 'who-set-you-up' || p.id === 'parking-garage' ? p : { ...p, status: 'done' }));
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    e.dispatch({ type: 'takeJob', id: 'parking-garage' });
    e.dispatch({ type: 'garage', event: 'start' });
    for (let i = 0; i < 6 && e.getState().jobPhase !== 'burned'; i++) e.dispatch({ type: 'garage', event: 'spotted' });
    expect(e.getState().jobPhase).toBe('burned');
    expect(e.getState().forum.find((p) => p.id === 'parking-garage')!.status).not.toBe('done');
    // side gigs still pay rep while burned, and re-check unlocks: the finale must stay locked
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    expect(e.getState().forum.find((p) => p.id === 'who-set-you-up')!.status).toBe('locked');
  });
  it('rep gates sit at least one point under the minimum rep a clean run earns', () => {
    const e = createEngine();
    const gates = Object.fromEntries(e.getState().forum.map((p) => [p.id, p.minRep ?? 0]));
    // minimum rep per finished contract is 3 (gym, arcade, moondaddy, dead air, garage)
    const order = ['arcade-kingpin', 'moondaddy', 'dead-air', 'parking-garage', 'who-set-you-up'];
    order.forEach((id, i) => expect(gates[id], id).toBeLessThanOrEqual(3 * (i + 1) - 1));
  });
});

describe('story order', () => {
  it('moondaddy waits for the arcade job to be done, not just for rep', () => {
    const e = createEngine();
    e.getState().rep = 30;
    markDone(e, 'neon-gym');
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    const st = (id: string) => e.getState().forum.find((p) => p.id === id)!.status;
    expect(st('arcade-kingpin')).toBe('open');
    expect(st('moondaddy')).toBe('locked');
    expect(st('dead-air')).toBe('locked');
    markDone(e, 'arcade-kingpin');
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    expect(st('moondaddy')).toBe('open');
    expect(st('dead-air')).toBe('locked');
  });
});

describe('board: locked contracts say why', () => {
  it('names the rep gate and the story job that has to come first', async () => {
    const { lockedWhy } = await import('../ui/forum');
    const e = createEngine();
    const md = e.getState().forum.find((p) => p.id === 'moondaddy')!;
    expect(lockedWhy(md, e.getState())).toBe('unlocks at rep 5 (you have 0), after arcade kingpin.');
    e.getState().rep = 9;
    expect(lockedWhy(md, e.getState())).toBe('unlocks after arcade kingpin.');
  });
});

describe('ghost reads the screen', () => {
  it('"decode the base64 in that KNG line" decodes the value we just grepped', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => term(e, c));
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    ['connect palace-office', 'login carla Muncher4Life', 'grep KNG /var/log/leaderboard/admin-api.log'].forEach((c) => term(e, c));
    chat(e, 'decode the base64 in that KNG line');
    expect(ghost(e).text).toContain('kev:');
    expect(ghost(e).ran).toEqual(['echo a2V2OmFyY2FkZWtpbmch | base64 -d']);
  });
});

describe('ghost cracks the hash on screen', () => {
  it('"crack the shared hash" uses the hash from the last query', async () => {
    const { SHARED_HASH } = await import('./missions/moonDaddy');
    const e = createEngine();
    e.getState().rep = 6;
    markDone(e, 'neon-gym', 'arcade-kingpin');
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    e.dispatch({ type: 'takeJob', id: 'moondaddy' });
    ['scan', 'connect undercity-mod', 'login modbot BanHammer!', `sql "SELECT handle, pw_hash FROM users WHERE pw_hash = '${SHARED_HASH}'"`, 'disconnect', 'cd cases/moondaddy'].forEach((c) => term(e, c));
    chat(e, 'crack the shared hash');
    expect(ghost(e).ran?.[0]).toBe(`hashid ${SHARED_HASH}`);
    expect(ghost(e).text).toContain('cracked it');
  });
});
