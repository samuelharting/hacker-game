import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { markDone } from '../testkit';
import { GARAGE_CODE, GARAGE_NOTES, GARAGE_WRONG_TRACE, checkCode, codesMatching, digitsOf } from './garage';

type E = ReturnType<typeof createEngine>;
const g = (e: E, event: 'start' | 'note' | 'spotted' | 'code' | 'leave', value?: string) => e.dispatch({ type: 'garage', event, value });
const lastLines = (e: E, n = 20) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');

function start(): E {
  const e = createEngine();
  e.getState().rep = 12;
  markDone(e, 'neon-gym', 'arcade-kingpin', 'moondaddy', 'dead-air');
  e.dispatch({ type: 'term', input: 'gig' });
  e.dispatch({ type: 'term', input: `solve ${e.getState().gig!.plain}` });
  expect(e.getState().forum.find((p) => p.id === 'parking-garage')!.status).toBe('open');
  e.dispatch({ type: 'takeJob', id: 'parking-garage' });
  g(e, 'start');
  return e;
}

describe('mission 6: parking garage code logic', () => {
  it('the three notes together pin down exactly one code', () => {
    expect(codesMatching()).toEqual(['3629']);
    expect(GARAGE_CODE).toBe('3629');
  });
  it('each note alone (or any two) leaves more than one code', () => {
    for (const n of GARAGE_NOTES) expect(codesMatching([n]).length).toBeGreaterThan(1);
    for (let i = 0; i < 3; i++) expect(codesMatching(GARAGE_NOTES.filter((_, k) => k !== i)).length).toBeGreaterThan(1);
  });
  it('checkCode / digitsOf', () => {
    expect(checkCode('3629')).toBe('open');
    expect(checkCode('3620')).toBe('wrong');
    expect(checkCode('36')).toBe('invalid');
    expect(checkCode('abcd')).toBe('invalid');
    expect(digitsOf('0123')).toEqual([0, 1, 2, 3]);
  });
});

describe('mission 6: parking garage job', () => {
  it('win: read the notes, open the cage, leave', () => {
    const e = start();
    for (const n of GARAGE_NOTES) g(e, 'note', n.id);
    g(e, 'note', 'pillar'); // duplicates are ignored
    expect(e.getState().objectives.find((o) => o.id === 'notes')!.done).toBe(true);
    e.dispatch({ type: 'term', input: 'notes' });
    expect(lastLines(e)).toContain('ends in 9');
    g(e, 'code', '3629');
    expect(e.getState().flags.garageOpen).toBe(true);
    const before = e.getState().xmr;
    g(e, 'leave');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(before + 0.9);
    expect(s.debrief!.every((d) => d.good)).toBe(true);
    expect(s.achievements).toContain('onfoot');
  });

  it('wrong codes beep and raise suspicion; leaving without the cage does not pay', () => {
    const e = start();
    g(e, 'code', '1234');
    expect(e.getState().trace).toBe(GARAGE_WRONG_TRACE);
    g(e, 'leave');
    expect(e.getState().jobPhase).toBe('briefed');
    expect(e.getState().xmr).toBeLessThan(0.5);
    g(e, 'start');
    g(e, 'code', '3629');
    g(e, 'leave');
    expect(e.getState().jobPhase).toBe('paid');
    expect(e.getState().debrief!.find((d) => d.topic === 'Keypad locks')!.good).toBe(false);
  });

  it('no network on this job: scan/connect refuse, ghost talks about the garage', () => {
    const e = start();
    e.dispatch({ type: 'term', input: 'scan' });
    expect(lastLines(e, 1)).toContain('no network on this job');
    expect(e.getState().trace).toBe(0);
    e.dispatch({ type: 'chat', input: 'hint' });
    expect(e.getState().chat.at(-1)!.text).toMatch(/notes|pillar|booth/);
    for (const n of GARAGE_NOTES) g(e, 'note', n.id);
    e.dispatch({ type: 'chat', input: 'what is the code?' });
    expect(e.getState().chat.at(-1)!.text).toContain('add up to 20');
  });

  it('fail: caught in the flashlight three times burns the test', () => {
    const e = start();
    for (let i = 0; i < 2; i++) g(e, 'spotted');
    expect(e.getState().jobPhase).toBe('inside');
    g(e, 'spotted');
    expect(e.getState().jobPhase).toBe('burned');
    expect(lastLines(e)).toContain('dale called it in');
    expect(e.getState().debrief!.find((d) => d.topic === 'Guard patrols')!.good).toBe(false);
    g(e, 'code', '3629'); // closed case ignores input
    expect(e.getState().flags.garageOpen).toBeFalsy();
  });

  it('burn, retry, retake: read-note state starts clean and still counts', () => {
    const e = start();
    for (const n of GARAGE_NOTES) g(e, 'note', n.id);
    expect(e.getState().flags.note_booth).toBe(true);
    for (let i = 0; i < 4; i++) g(e, 'spotted');
    expect(e.getState().jobPhase).toBe('burned');
    e.dispatch({ type: 'term', input: 'retry' });
    e.dispatch({ type: 'takeJob', id: 'parking-garage' });
    expect(e.getState().flags.note_booth).toBe(false);
    g(e, 'start');
    for (const n of GARAGE_NOTES) g(e, 'note', n.id);
    expect(e.getState().objectives.find((o) => o.id === 'notes')!.done).toBe(true);
    g(e, 'code', '3629');
    g(e, 'leave');
    expect(e.getState().debrief!.find((d) => d.topic === 'Written-down codes')!.good).toBe(true);
  });
});
