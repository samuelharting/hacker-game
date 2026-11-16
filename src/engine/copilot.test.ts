import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { md5, toB64 } from './shell';

const chat = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'chat', input });
const lastGhost = (e: ReturnType<typeof createEngine>) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;

// fixture: interleaved rows so `uniq -c` without `sort` miscounts
const LOG = ['ana 900 14:02', 'KING 99999 03:11', 'bo 120 14:30', 'KING 88888 03:12', 'ana 300 15:00', 'KING 97000 03:15', 'bo 50 16:00', 'ana 410 17:20', 'cy 75 18:00', 'ana 220 19:00'].join('\n');

function withFixture() {
  const e = createEngine();
  const w = e._internal();
  w.relay['/home/n0body/cases/scores.log'] = { content: LOG };
  w.relay['/home/n0body/cases/key.b64'] = { content: toB64('stream_key=deadbeef') };
  return e;
}

describe('ghost as copilot', () => {
  it('triage shows exact commands + a one-line why, and the first one is sloppy', () => {
    const e = withFixture();
    chat(e, 'find the weird rows in the score log');
    const m = lastGhost(e);
    expect(m.ran?.some((c) => /uniq -c/.test(c))).toBe(true);
    expect(m.ran?.some((c) => /\| uniq -c/.test(c) && !/sort \| uniq/.test(c))).toBe(true); // wrong: no sort before uniq
    expect(m.why).toBeTruthy();
    expect(m.text).toContain('99999');
    // the commands really ran in the terminal, tagged as ghost
    expect(e.getState().terminal.some((l) => l.kind === 'in' && l.text.includes('# ghost') && l.text.includes('uniq -c'))).toBe(true);
  });
  it('asking ghost to double-check reruns it with the right flags and a different answer', () => {
    const e = withFixture();
    chat(e, 'find the weird rows in the score log');
    const sloppy = lastGhost(e).text;
    chat(e, 'are you sure? double check that');
    const fixed = lastGhost(e);
    expect(fixed.ran?.some((c) => /sort \| uniq -c \| sort -nr/.test(c))).toBe(true);
    expect(fixed.text).toContain('ana (4)');
    expect(sloppy).not.toContain('ana (4)');
    expect(e._internal().caughtSlips).toBe(1);
  });
  it('ghost v2 does not slip', () => {
    const e = withFixture();
    e.getState().upgrades.push('ghost2');
    chat(e, 'triage scores.log');
    expect(lastGhost(e).ran?.some((c) => /sort \| uniq -c/.test(c))).toBe(true);
  });
  it('sql triage on a host table, sloppy ORDER BY without DESC', () => {
    const e = createEngine();
    const w = e._internal();
    // put a table on the relay box via a fake connected host
    w.connected = { ip: '10.9.9.9', id: 'db', name: 'arcade-db', kind: 'server', access: 'open', files: [], banner: '', tables: { scores: [{ id: 1, player: 'ana', score: 900 }, { id: 2, player: 'KING', score: 99999 }, { id: 3, player: 'bo', score: 120 }, { id: 4, player: 'bo', score: 130 }] } };
    chat(e, 'anything weird in the scores table?');
    const m = lastGhost(e);
    expect(m.ran?.some((c) => c.startsWith('sql "SELECT * FROM scores ORDER BY score LIMIT'))).toBe(true);
    chat(e, 'check again');
    expect(lastGhost(e).text).toContain('99999');
  });
  it('decodes base64 and identifies + cracks a hash', () => {
    const e = withFixture();
    chat(e, 'decode the base64 in cases/key.b64');
    expect(lastGhost(e).text).toContain('stream_key=deadbeef');
    chat(e, `what hash is ${md5('letmein')}`);
    expect(lastGhost(e).text).toContain('MD5');
    chat(e, `crack ${md5('letmein')}`);
    expect(lastGhost(e).text).toContain('letmein');
  });
  it('gym ghost replies still show a why', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    chat(e, 'scan the network');
    expect(lastGhost(e).why).toMatch(/map/);
  });
});
