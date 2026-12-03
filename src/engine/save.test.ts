import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { withAutosave } from './autosave';
import { SAVE_KEY, SAVE_VERSION, parseSave, readSave, toSave, type StorageLike } from './save';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const gym = ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!', 'tv set "hi"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect'];
function memStore(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

describe('save / load', () => {
  it('round trip: finished gym job comes back done, with rep, wallet and achievements', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store);
    a.game.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => a.game.dispatch({ type: 'term', input: c }));
    const before = a.game.getState();
    expect(before.jobPhase).toBe('paid');
    const saved = readSave(store)!;
    expect(saved.v).toBe(SAVE_VERSION);
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: saved });
    const s = e2.getState();
    expect(s.rep).toBe(before.rep);
    expect(s.xmr).toBe(before.xmr);
    expect(s.achievements).toEqual(before.achievements);
    expect(s.forum.find((p) => p.id === 'neon-gym')!.status).toBe('done');
    expect(s.forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open');
    expect(s.activeJobId).toBeNull();
    expect(s.jobPhase).toBe('idle');
  });

  it('an older save without a job snapshot puts the unfinished contract back on the board', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: toSave(e.getState()) });
    expect(e2.getState().forum.find((p) => p.id === 'neon-gym')!.status).toBe('open');
    expect(e2.getState().activeJobId).toBeNull();
    e2.dispatch({ type: 'takeJob', id: 'neon-gym' });
    expect(e2.getState().activeJobId).toBe('neon-gym');
  });

  it('reloading mid-contract resumes the gym job: same host, login, trace, logs and objectives', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store);
    a.game.dispatch({ type: 'takeJob', id: 'neon-gym' });
    ['scan', 'connect 10.0.7.12', 'cat notes.txt', 'connect signage-ctl', 'login signage Pump1tUp!'].forEach((c) => a.game.dispatch({ type: 'term', input: c }));
    const before = a.game.getState();
    const raw = readSave(store)!;
    expect(raw.job?.id).toBe('neon-gym');
    // survives a JSON round trip (localStorage)
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: parseSave(JSON.stringify(raw))! });
    const s = e2.getState();
    expect(s.activeJobId).toBe('neon-gym');
    expect(s.forum.find((p) => p.id === 'neon-gym')!.status).toBe('taken');
    expect(s.jobPhase).toBe('inside');
    expect(s.trace).toBeCloseTo(before.trace);
    expect(s.traceRate).toBeGreaterThan(0);
    expect(s.objectives.find((o) => o.id === 'creds')!.done).toBe(true);
    expect(s.log.length).toBe(before.log.length);
    expect(s.terminal.at(-1)!.text).toContain('[save] resumed');
    // still logged in on signage-ctl: finish the job without logging in again
    ['tv set "back again"', 'login admin admin', 'sudo -i', 'cat /root/flag.txt', 'cleanup', 'disconnect'].forEach((c) => term(e2, c));
    expect(e2.getState().jobPhase).toBe('paid');
    expect(e2.getState().achievements).toContain('clean');
  });

  it('reloading mid-investigation keeps found evidence and the case files on the relay', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    gym.forEach((c) => term(e, c));
    e.dispatch({ type: 'takeJob', id: 'arcade-kingpin' });
    term(e, 'grep KNG cases/arcade-kingpin/scores.log');
    const found = e._internal().found.size;
    expect(found).toBeGreaterThan(0);
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: JSON.parse(JSON.stringify(toSave(e.getState(), 0, e.jobSnapshot()))) });
    expect(e2.getState().activeJobId).toBe('arcade-kingpin');
    expect(e2._internal().found.size).toBe(found);
    term(e2, 'cat cases/arcade-kingpin/scores.log');
    expect(e2.getState().terminal.at(-1)!.kind).not.toBe('err');
    for (const c of ['connect palace-office', 'login carla Muncher4Life', `sql "SELECT * FROM scores WHERE initials = 'KNG'"`, "grep KNG /var/log/leaderboard/admin-api.log | head -n 1 | awk '{print $6}' | cut -d= -f2 | base64 -d", 'accuse kev']) term(e2, c);
    expect(e2.getState().jobPhase).toBe('paid');
  });

  it('a garage save resumes at the car with the read notes, and a corrupt job only drops the job', () => {
    const e = createEngine();
    const st = e.getState();
    st.rep = 12;
    st.forum.forEach((p) => { if (['neon-gym', 'arcade-kingpin', 'moondaddy', 'dead-air'].includes(p.id)) p.status = 'done'; });
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    e.dispatch({ type: 'takeJob', id: 'parking-garage' });
    e.dispatch({ type: 'garage', event: 'start' });
    e.dispatch({ type: 'garage', event: 'note', value: 'pillar' });
    const sv = toSave(e.getState(), 0, e.jobSnapshot());
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: sv });
    expect(e2.getState().jobPhase).toBe('briefed');
    expect(e2.getState().flags.onsite).toBe(false);
    expect(e2.getState().flags.note_pillar).toBe(true);
    expect(e2._internal().garage!.notes.has('pillar')).toBe(true);
    const bad = parseSave(JSON.stringify({ ...sv, job: { id: 'parking-garage', phase: 'party', trace: 'x' } }))!;
    expect(bad).not.toBeNull();
    expect(bad.job).toBeNull();
    const e3 = createEngine();
    e3.dispatch({ type: 'load', save: bad });
    expect(e3.getState().activeJobId).toBeNull();
    expect(e3.getState().forum.find((p) => p.id === 'parking-garage')!.status).toBe('open');
    expect(e3.getState().rep).toBe(e.getState().rep);
  });

  it('autosave also writes when a tick pushes the trace past a 5% step', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store);
    a.game.dispatch({ type: 'takeJob', id: 'neon-gym' });
    ['scan', 'connect 10.0.7.12'].forEach((c) => a.game.dispatch({ type: 'term', input: c }));
    const n = a.saves;
    for (let i = 0; i < 200; i++) a.game.dispatch({ type: 'tick', dt: 0.1 });
    expect(a.saves).toBeGreaterThan(n);
    expect(readSave(store)!.job!.trace).toBeGreaterThan(5);
  });

  it('corrupt JSON or another version is ignored', () => {
    expect(parseSave('{not json')).toBeNull();
    expect(parseSave(JSON.stringify({ ...toSave(createEngine().getState()), v: 999 }))).toBeNull();
    expect(parseSave(JSON.stringify({ v: SAVE_VERSION, xmr: 'lots' }))).toBeNull();
    expect(parseSave(null)).toBeNull();
    const store = memStore();
    store.setItem(SAVE_KEY, '}}}');
    expect(readSave(store)).toBeNull();
  });

  it('blocked storage never throws', () => {
    const angry: StorageLike = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readSave(angry)).toBeNull();
    const a = withAutosave(createEngine(), angry);
    expect(() => a.game.dispatch({ type: 'takeJob', id: 'neon-gym' })).not.toThrow();
    expect(() => a.clear()).not.toThrow();
  });

  it('autosave waits for the boot choice, skips idle ticks, and reset leaves a fresh save', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store, { enabled: false });
    a.game.dispatch({ type: 'takeJob', id: 'neon-gym' });
    expect(store.map.has(SAVE_KEY)).toBe(false);
    a.enable();
    expect(store.map.has(SAVE_KEY)).toBe(true);
    const n = a.saves;
    a.game.dispatch({ type: 'tick', dt: 0.1 });
    expect(a.saves).toBe(n);
    gym.forEach((c) => a.game.dispatch({ type: 'term', input: c }));
    expect(readSave(store)!.rep).toBeGreaterThan(0);
    a.game.dispatch({ type: 'term', input: 'reset' });
    expect(readSave(store)!.rep).toBe(0);
    expect(readSave(store)!.forum['neon-gym']).toBe('open');
  });

  it('saved statuses only overlay posts that still exist; new gates come from the build', () => {
    const e = createEngine();
    const sv = toSave(e.getState());
    sv.forum = { 'neon-gym': 'done', 'gone-contract': 'done' };
    sv.rep = 3;
    e.dispatch({ type: 'load', save: sv });
    expect(e.getState().forum.some((p) => p.id === 'gone-contract')).toBe(false);
    expect(e.getState().forum.find((p) => p.id === 'arcade-kingpin')!.status).toBe('open'); // gate re-checked on load
  });
  it('the ghost probe on page load never writes a save (no phantom Continue for new players)', () => {
    const store = memStore();
    const a = withAutosave(createEngine(), store);
    a.game.dispatch({ type: 'aiInfo', configured: false });
    a.game.dispatch({ type: 'tick', dt: 0.5 });
    expect(store.map.has(SAVE_KEY)).toBe(false);
  });
});

describe('resume: finale + new game+', () => {
  it('a save at the finale ending choice resumes there, and expose pays', async () => {
    const { FRAME_HASH } = await import('./missions/whoSetYouUp');
    const e = createEngine();
    const st = e.getState();
    st.rep = 30;
    st.forum.forEach((p) => { if (p.id !== 'who-set-you-up') p.status = 'done'; });
    term(e, 'gig');
    term(e, `solve ${e.getState().gig!.plain}`);
    e.dispatch({ type: 'takeJob', id: 'who-set-you-up' });
    term(e, 'grep legday cases/who-set-you-up/relay-auth.log');
    term(e, 'pcap read cases/who-set-you-up/busstop.pcap');
    const up = e.getState().pcap!.packets.find((p) => /playlist/.test(p.info))!;
    e.dispatch({ type: 'pcap', op: 'follow', value: up.stream });
    for (const c of [`crack ${FRAME_HASH} wordlists/board-handles.txt`, 'connect board-db', 'login mod_ro readonly42', `sql "SELECT * FROM payments WHERE to_handle = 'task_force_tipline'"`, 'accuse leglday_larry']) term(e, c);
    expect(e.getState().flags.chooseEnding).toBe(true);
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: parseSave(JSON.stringify(toSave(e.getState(), 0, e.jobSnapshot())))! });
    expect(e2.getState().jobPhase).toBe('exfil');
    expect(e2.getState().flags.chooseEnding).toBe(true);
    const xmr = e2.getState().xmr;
    term(e2, 'expose');
    expect(e2.getState().ending).toBe('expose');
    expect(e2.getState().jobPhase).toBe('paid');
    expect(e2.getState().xmr).toBeGreaterThan(xmr);
  });
  it('a new game+ case resumes mid-contract after the Flip ending', async () => {
    const { BLUE_ID } = await import('./missions/blueGym');
    const e = createEngine();
    const sv = toSave(e.getState());
    sv.ending = 'flip';
    sv.rep = 20;
    sv.forum = Object.fromEntries(Object.keys(sv.forum).map((id) => [id, 'done' as const]));
    e.dispatch({ type: 'load', save: sv });
    e.dispatch({ type: 'takeJob', id: BLUE_ID });
    for (const c of ['scan', 'connect neon-siem', 'login blueteam CoffeeFirst!', 'grep ALERT /var/log/ids/alerts.log']) term(e, c);
    const found = e._internal().found.size;
    expect(found).toBeGreaterThan(0);
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: parseSave(JSON.stringify(toSave(e.getState(), 0, e.jobSnapshot())))! });
    expect(e2.getState().activeJobId).toBe(BLUE_ID);
    expect(e2.getState().forum.find((p) => p.id === BLUE_ID)!.status).toBe('taken');
    expect(e2._internal().found.size).toBe(found);
    expect(e2.getState().jobPhase).toBe('inside'); // still on neon-siem
    term(e2, 'disconnect');
    term(e2, 'cat cases/blue-gym/brief.txt');
    expect(e2.getState().terminal.at(-1)!.kind).not.toBe('err');
  });
});
