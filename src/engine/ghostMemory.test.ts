import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { toSave, parseSave } from './save';
import { memoryIntro, trustLabel, trustScore, trustAside } from './ghostMemory';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: E, input: string) => e.dispatch({ type: 'chat', input });
const ghost = (e: E) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;
const gym = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect'];
const LOG = ['ana 900 14:02', 'KING 99999 03:11', 'bo 120 14:30', 'KING 88888 03:12', 'ana 300 15:00', 'KING 97000 03:15', 'bo 50 16:00', 'ana 410 17:20', 'cy 75 18:00', 'ana 220 19:00'].join('\n');

describe('ghost memory + trust meter', () => {
  it('counts a slip you caught (asked "are you sure?") and one you let slide', () => {
    const e = createEngine();
    e._internal().relay['/home/n0body/cases/scores.log'] = { content: LOG };
    chat(e, 'find the weird rows in the score log'); // first triage is sloppy
    expect(e.getState().ghost.slips).toBe(1);
    chat(e, 'are you sure? double check that');
    expect(e.getState().ghost).toMatchObject({ slips: 1, caught: 1 });
    expect(trustScore(e.getState().ghost)).toBe(100);
    expect(trustLabel(e.getState().ghost)).toBe('you keep me honest');
    chat(e, 'find the weird rows in the score log');
    chat(e, 'find the weird rows in the score log');
    chat(e, 'find the weird rows in the score log'); // 4th triage slips again, not checked
    expect(e.getState().ghost).toMatchObject({ slips: 2, caught: 1 });
    expect(trustScore(e.getState().ghost)).toBe(50);
  });

  it("the gym's made-up password: a slip, caught if you never typed it", () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    chat(e, "what's the login password for that box?");
    expect(ghost(e).text).toContain('admin123');
    expect(e.getState().ghost.slips).toBe(1);
    gym.slice(1).forEach((c) => term(e, c));
    expect(e.getState().jobPhase).toBe('paid');
    expect(e.getState().ghost).toMatchObject({ slips: 1, caught: 1 });
    expect(e.getState().ghost.cases).toEqual([{ id: 'neon-gym', win: true, slips: 1, caught: 1 }]);

    const f = createEngine();
    f.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(f, 'scan');
    chat(f, "what's the login password for that box?");
    term(f, 'connect signage-ctl');
    term(f, 'login admin admin123'); // trusted it
    gym.slice(1).forEach((c) => term(f, c));
    expect(f.getState().ghost).toMatchObject({ slips: 1, caught: 0 });
  });

  it('remembers closed cases and brings them up on a later job', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => term(e, c));
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    expect(ghost(e).text).toContain('the gym TVs'); // generic callback to the last closed case
    for (const c of ['grep KNG cases/arcade-kingpin/scores.log', 'connect palace-office', 'login carla Muncher4Life', `sql "SELECT * FROM scores WHERE initials = 'KNG'"`, "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d", 'accuse kev']) term(e, c);
    expect(e.getState().ghost.cases.map((c) => c.id)).toEqual(['neon-gym', 'arcade-kingpin']);
    // moondaddy links back to the arcade specifically
    expect(memoryIntro(e.getState().ghost, 'moondaddy')).toContain("carla's arcade");
    // a burned case gets mentioned on the next job
    expect(memoryIntro({ slips: 0, caught: 0, cases: [{ id: 'dead-air', win: false, slips: 0, caught: 0 }] }, 'parking-garage')).toContain('burned on the radio station');
    expect(memoryIntro({ slips: 0, caught: 0, cases: [] }, 'neon-gym')).toBeNull();
  });

  it('hints nag you to verify when you rarely catch ghost, and memory survives a save', () => {
    const low = { slips: 4, caught: 1, cases: [{ id: 'neon-gym', win: true, slips: 4, caught: 1 }] };
    expect(trustAside(low)).toContain('caught 1 of my 4');
    expect(trustLabel(low)).toBe('you trust me too much');
    const e = createEngine();
    e.getState().ghost = low;
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: parseSave(JSON.stringify(toSave(e.getState())))! });
    expect(e2.getState().ghost).toEqual(low);
    // older save without the field: fresh memory
    const old = JSON.parse(JSON.stringify(toSave(createEngine().getState())));
    delete old.ghost;
    const e3 = createEngine();
    e3.dispatch({ type: 'load', save: parseSave(JSON.stringify(old))! });
    expect(e3.getState().ghost).toEqual({ slips: 0, caught: 0, cases: [] });
    // caught can never exceed slips, even from a hand-edited save
    expect(parseSave(JSON.stringify({ ...old, ghost: { slips: 1, caught: 9, cases: [] } }))!.ghost!.caught).toBe(1);
    // the real-model prompt sees the memory
    expect(e2.aiContext!()).toContain('caught 1/4');
  });
});

describe('ghost memory in hints + per-job flags', () => {
  it('a player with no slips yet still hears about a past case in the first hint, once', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => term(e, c));
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    expect(e.getState().ghost.slips).toBe(0);
    chat(e, 'hint');
    expect(ghost(e).text).toContain('the gym TVs');
    chat(e, 'hint');
    expect(ghost(e).text).not.toContain('the gym TVs');
  });
  it("trusting the made-up password, burning and retrying clean doesn't count as a catch", () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    chat(e, "what's the login password for that box?");
    term(e, 'connect signage-ctl');
    term(e, 'login admin admin123');
    for (let i = 0; i < 8000 && e.getState().jobPhase !== 'burned'; i++) e.dispatch({ type: 'tick', dt: 0.1 });
    expect(e.getState().jobPhase).toBe('burned');
    term(e, 'retry');
    expect(e.getState().flags.ghostLied).toBe(false);
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => term(e, c));
    expect(e.getState().jobPhase).toBe('paid');
    expect(e.getState().ghost).toMatchObject({ slips: 1, caught: 0 });
  });
});
