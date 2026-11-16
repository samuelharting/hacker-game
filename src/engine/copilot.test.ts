import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { md5, toB64 } from './shell';
import { copilotReply } from './copilot';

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

describe('ghost finds files from loose words', () => {
  const fs = {
    '/var/log/auth.log': { content: 'a\nb' },
    '/srv/playout/backup/streamcast.conf.bak': { content: 'x=1' },
    '/srv/playout/backup/CHANGES.txt': { content: 'notes' },
    '/home/n0body/cases/moondaddy/profiles.txt': { content: 'p' },
    '/home/n0body/cases/x/payload.bin': { content: '\u0000hi there\u0000', kind: 'binary' as const },
  };
  const ask = (t: string) => copilotReply(t, { fs, cwd: '/home/n0body', exec: () => ({ ok: true, out: '' }), sloppy: false, lastSlip: null });
  it.each([
    ['read the profiles', 'cat cases/moondaddy/profiles.txt'],
    ['open profile', 'cat cases/moondaddy/profiles.txt'],
    ['show me the porfiles', 'cat cases/moondaddy/profiles.txt'],
    ['read the log', 'cat /var/log/auth.log'],
    ['check the backup', 'cat /srv/playout/backup/streamcast.conf.bak'],
    ['open the changes', 'cat /srv/playout/backup/CHANGES.txt'],
    ['what\'s in the payload', 'strings cases/x/payload.bin'],
  ])('%s', (t, cmd) => {
    expect(ask(t)!.run).toContain(cmd);
  });
});

describe('ghost prefers the case you are on', () => {
  const fs = {
    '/home/n0body/cases/arcade-kingpin/scores.log': { content: 'a' },
    '/home/n0body/cases/who-set-you-up/relay-auth.log': { content: 'b' },
    '/home/n0body/wordlists/rockyou-lite.txt': { content: 'password\nadmin' },
    '/home/n0body/wordlists/board-handles.txt': { content: 'legday123\nlegday4life' },
  };
  const ask = (t: string) => copilotReply(t, { fs, cwd: '/home/n0body', exec: (l) => (l.includes('board-handles') ? { ok: true, out: `[+] x : legday4life   (2/2 tried)` } : { ok: true, out: '[-] exhausted 2 words. not in this list.' }), sloppy: false, lastSlip: null, focus: '/home/n0body/cases/who-set-you-up/' });
  it('"read the log" picks the current case log over an old job', () => {
    expect(ask('read the log')!.run).toEqual(['cat cases/who-set-you-up/relay-auth.log']);
  });
  it('cracking tries every wordlist until one hits', () => {
    const r = ask(`crack ${md5('legday4life')} password`)!;
    expect(r.run.filter((c) => c.startsWith('crack'))).toHaveLength(2);
    expect(r.text).toContain('legday4life');
  });
});

describe('ghost queries tables by a word from the question', () => {
  const tables = { payments: [{ id: 1, from_handle: 'larry', to_handle: 'task_force_tipline', memo: 'tip' }, { id: 2, from_handle: 'carla', to_handle: 'n0body', memo: 'pay' }] };
  const ask = (t: string) => copilotReply(t, { fs: {}, cwd: '/', tables, exec: () => ({ ok: true, out: '' }), sloppy: false, lastSlip: null });
  it('filters instead of dumping', () => {
    expect(ask('who paid the tipline? check the payments table')!.run).toEqual([`sql "SELECT * FROM payments WHERE to_handle = 'task_force_tipline'"`]);
  });
  it('dumps (and warns) when nothing matches', () => {
    expect(ask('show me the payments')!.run).toEqual(['sql "SELECT * FROM payments"']);
  });
});
