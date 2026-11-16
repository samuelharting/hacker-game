import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { toSave } from '../save';
import { BLUE_ID } from './blueGym';

type E = ReturnType<typeof createEngine>;
const term = (e: E, ...lines: string[]) => lines.forEach((input) => e.dispatch({ type: 'term', input }));
const lastLines = (e: E, n = 30) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');

/** a save right after the Flip ending: every contract done */
function afterFlip(): E {
  const e = createEngine();
  const sv = toSave(e.getState());
  sv.ending = 'flip';
  sv.rep = 20;
  sv.forum = Object.fromEntries(Object.keys(sv.forum).map((id) => [id, 'done' as const]));
  e.dispatch({ type: 'load', save: sv });
  return e;
}
function start(): E {
  const e = afterFlip();
  expect(e.getState().forum.find((p) => p.id === BLUE_ID)!.status).toBe('open');
  e.dispatch({ type: 'takeJob', id: BLUE_ID });
  expect(e.getState().activeJobId).toBe(BLUE_ID);
  return e;
}

describe('new game+: blue team at neon gym', () => {
  it('is on the board after a Flip save is loaded, and nowhere in a fresh game', () => {
    expect(createEngine().getState().forum.some((p) => p.id === BLUE_ID)).toBe(false);
    expect(afterFlip().getState().forum.find((p) => p.id === BLUE_ID)!.status).toBe('open');
  });

  it('win as the defender: alerts, default creds in the capture, lease -> portal, accuse kid_kilowatt', () => {
    const e = start();
    term(e, 'cat cases/blue-gym/brief.txt');
    term(e, 'pcap read cases/blue-gym/guest-wifi.pcap');
    const login = e.getState().pcap!.packets.find((p) => /user=admin&pass=admin/.test(p.payload ?? ''))!;
    e.dispatch({ type: 'pcap', op: 'select', value: login.n });
    expect(lastLines(e)).toContain('[evidence] they got in as admin / admin');
    term(e, 'scan', 'connect neon-siem', 'login blueteam CoffeeFirst!');
    term(e, 'grep ALERT /var/log/ids/alerts.log');
    expect(lastLines(e)).toContain('[evidence] the alerts show a burst');
    term(e, 'grep 10.0.7.77 /var/lib/dhcp/leases.txt');
    expect(lastLines(e)).toContain('[evidence] 10.0.7.77 is a device called noob-deck');
    term(e, `sql "SELECT * FROM guest_portal WHERE device = 'noob-deck'"`);
    expect(lastLines(e)).toContain('[evidence] the guest portal says noob-deck');
    const xmr = e.getState().xmr;
    term(e, 'accuse kid_kilowatt');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(xmr + 0.4);
    expect(s.forum.find((p) => p.id === BLUE_ID)!.status).toBe('done');
    expect(s.ending).toBe('flip'); // the badge stays on the desk
    expect(s.debrief!.map((d) => d.topic)).toEqual(expect.arrayContaining(['Detection', 'Default credentials', 'Attribution']));
    // finished case survives a reload
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: toSave(s) });
    expect(e2.getState().forum.find((p) => p.id === BLUE_ID)!.status).toBe('done');
  });

  it('cleanup is not a defender verb', () => {
    const e = start();
    term(e, 'scan', 'connect neon-siem', 'login blueteam CoffeeFirst!', 'cleanup');
    expect(lastLines(e, 2)).toContain('nothing to wipe');
  });

  it('accusing yourself (or larry) blows the case', () => {
    const e = start();
    term(e, 'accuse n0body');
    expect(e.getState().jobPhase).toBe('burned');
    expect(lastLines(e)).toContain('nice try');
    expect(e.getState().forum.find((p) => p.id === BLUE_ID)!.status).not.toBe('done');
  });

  it('naming the kid without proof is refused', () => {
    const e = start();
    term(e, 'accuse kid_kilowatt');
    expect(e.getState().jobPhase).not.toBe('paid');
    expect(lastLines(e, 2)).toContain('missing');
  });

  it('help still works on this job', () => {
    const e = start();
    term(e, 'help sql');
    expect(lastLines(e, 6)).toContain('examples:');
  });
  it('ghost triages the SIEM alerts and gives case hints', () => {
    const e = start();
    term(e, 'scan', 'connect neon-siem', 'login blueteam CoffeeFirst!');
    e.dispatch({ type: 'chat', input: 'triage the alerts log for anything weird' });
    const g = e.getState().chat.filter((m) => m.from === 'model').at(-1)!;
    expect(g.ran?.length ?? 0).toBeGreaterThan(0);
    expect(g.ran!.join(' ')).toMatch(/alerts\.log/);
    e.dispatch({ type: 'chat', input: 'hint' });
    const h = e.getState().chat.filter((m) => m.from === 'model').at(-1)!;
    expect(h.text.length).toBeGreaterThan(10);
  });
});
