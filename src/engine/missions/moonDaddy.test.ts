import { describe, expect, it } from 'vitest';
import { createEngine } from '../engine';
import { markDone } from '../testkit';
import { BIO_B64, SCAM_WALLET, SHARED_HASH } from './moonDaddy';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const chat = (e: E, input: string) => e.dispatch({ type: 'chat', input });
const lastLines = (e: E, n = 30) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');
const ghost = (e: E) => e.getState().chat.filter((m) => m.from === 'model').at(-1)!;

function start(): E {
  const e = createEngine();
  e.getState().rep = 6; // as if gym + arcade were done
  markDone(e, 'neon-gym', 'arcade-kingpin');
  e.dispatch({ type: 'term', input: 'gig' });
  e.dispatch({ type: 'term', input: `solve ${e.getState().gig!.plain}` }); // rep change re-checks unlocks
  expect(e.getState().forum.find((p) => p.id === 'moondaddy')!.status).toBe('open');
  e.dispatch({ type: 'takeJob', id: 'moondaddy' });
  expect(e.getState().activeJobId).toBe('moondaddy');
  return e;
}

describe('mission 3: moondaddy', () => {
  it('stays locked at low rep', () => {
    const e = createEngine();
    expect(e.getState().forum.find((p) => p.id === 'moondaddy')!.status).toBe('locked');
  });

  it('win by hand: decode the bio, match the hash, follow the wallet, accuse grandpa_gains', () => {
    const e = start();
    term(e, 'cd cases/moondaddy');
    term(e, `echo ${BIO_B64} | base64 -d`);
    expect(lastLines(e)).toContain('[evidence] the bio blob decodes');
    term(e, `grep ${SCAM_WALLET} profiles.txt`);
    expect(lastLines(e)).toContain("[evidence] the scam wallet is also grandpa_gains' tip jar");
    term(e, 'connect undercity-mod');
    term(e, 'login modbot BanHammer!');
    term(e, `sql "SELECT handle, pw_hash FROM users WHERE handle = 'MoonDaddy'"`);
    expect(lastLines(e)).toContain(SHARED_HASH);
    term(e, `hashid ${SHARED_HASH}`);
    term(e, `sql "SELECT handle, last_ip FROM users WHERE pw_hash = '${SHARED_HASH}'"`);
    expect(lastLines(e)).toContain('same unsalted MD5 hash');
    term(e, 'sudo -i');
    term(e, 'cat /root/flag.txt');
    term(e, 'disconnect');
    term(e, `crack ${SHARED_HASH} crypto-words.txt`);
    expect(lastLines(e)).toContain('tothemoon1');
    const before = e.getState().xmr;
    term(e, 'accuse grandpa_gains');
    const s = e.getState();
    expect(s.jobPhase).toBe('paid');
    expect(s.xmr).toBeCloseTo(before + 0.9);
    expect(s.debrief!.find((d) => d.topic === 'Password reuse links identities')!.good).toBe(true);
    expect(s.trace).toBeLessThan(60);
  });

  it('ghost finds the shared hash with a GROUP BY', () => {
    const e = start();
    term(e, 'connect undercity-mod');
    term(e, 'login modbot BanHammer!');
    chat(e, 'does anyone share the same password hash?');
    expect(ghost(e).ran![0]).toContain('GROUP BY pw_hash');
    expect(ghost(e).text).toContain('grandpa_gains');
    expect(lastLines(e, 60)).toContain('[evidence] MoonDaddy and grandpa_gains');
  });

  it('fail: blaming the bot seller blows the case', () => {
    const e = start();
    term(e, `echo ${BIO_B64} | base64 -d`);
    term(e, 'accuse lil_satoshi');
    const s = e.getState();
    expect(s.jobPhase).toBe('burned');
    expect(s.debrief!.find((d) => d.topic === 'Tools are not culprits')!.good).toBe(false);
  });

  it('fail: dumping the whole users table tips him off', () => {
    const e = start();
    term(e, 'connect undercity-mod');
    term(e, 'login modbot BanHammer!');
    const t0 = e.getState().trace;
    term(e, 'sql "SELECT * FROM users"');
    expect(e.getState().trace - t0).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 4000 && e.getState().jobPhase !== 'burned'; i++) e.dispatch({ type: 'tick', dt: 0.1 });
    expect(e.getState().jobPhase).toBe('burned');
    expect(lastLines(e)).toContain('grandpa_gains saw your queries');
  });
});
