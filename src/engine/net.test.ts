import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';

const term = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'term', input });
const lastOut = (e: ReturnType<typeof createEngine>, n = 60) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');
const gym = () => {
  const e = createEngine();
  e.dispatch({ type: 'takeJob', id: 'neon-gym' });
  term(e, 'scan');
  return e;
};

describe('HTTP like curl really behaves', () => {
  it('fetches the open share and its notes', () => {
    const e = gym();
    term(e, 'curl http://10.0.7.12/Public/');
    expect(lastOut(e)).toContain('Index of /Public/');
    expect(lastOut(e)).toContain('notes.txt');
    term(e, 'curl -s http://10.0.7.12/Public/notes.txt');
    expect(lastOut(e)).toContain('user: signage   pass: Pump1tUp!');
  });
  it('follows redirects only with -L', () => {
    const e = gym();
    term(e, 'curl http://10.0.7.12/');
    expect(lastOut(e)).toContain('<a href="/Public/">Public</a>');
    term(e, 'curl -L -s http://10.0.7.12/');
    expect(lastOut(e)).toContain('notes.txt');
  });
  it('401s without creds and succeeds with basic auth', () => {
    const e = gym();
    term(e, 'curl -s http://10.0.7.40:8080/api/displays');
    expect(lastOut(e)).toContain('401 Authorization Required');
    term(e, 'curl -s -u signage:Pump1tUp! http://10.0.7.40:8080/api/displays');
    expect(lastOut(e)).toContain('"displays":["lobby-tv","cardio-tv"]');
  });
  it('reports DNS and refused ports like curl', () => {
    const e = gym();
    term(e, 'curl http://nope.local/');
    expect(lastOut(e)).toContain('(6) Could not resolve host');
    term(e, 'curl http://10.0.7.40:9999/');
    expect(lastOut(e)).toContain('(7) Failed to connect');
  });
});

describe('ssh prompt flow', () => {
  it('asks for a password and logs in', () => {
    const e = gym();
    term(e, 'ssh signage@signage-ctl');
    expect(lastOut(e)).toContain("signage@10.0.7.40's password:");
    term(e, 'Pump1tUp!');
    expect(lastOut(e)).toContain('Welcome to');
    expect(e.getState().terminal.some((l) => l.text.includes('SignageCtl 3.4'))).toBe(true);
    term(e, 'cat README.gym');
    expect(lastOut(e)).toContain('admin panel');
    term(e, 'curl -s http://10.0.7.40:8080/admin');
    expect(lastOut(e)).toContain('Admin login');
  });
  it('a wrong password costs trace', () => {
    const e = gym();
    const before = e.getState().trace;
    term(e, 'ssh signage@signage-ctl');
    term(e, 'wrongpass');
    expect(lastOut(e)).toContain('Permission denied');
    expect(e.getState().trace).toBeGreaterThan(before);
  });
});

describe('brute force and dir busting', () => {
  it('hydra finds the account from a wordlist', () => {
    const e = gym();
    term(e, 'hydra -l signage -P wordlists/short.txt ssh://10.0.7.40');
    expect(lastOut(e)).toContain('password: Pump1tUp!');
    expect(lastOut(e)).toContain('1 valid password found');
  });
  it('gobuster surfaces the hidden admin', () => {
    const e = gym();
    term(e, 'gobuster dir -u http://10.0.7.40:8080/ -w wordlists/common.txt');
    expect(lastOut(e)).toMatch(/\/admin\s+\(Status: 200\)/);
    expect(lastOut(e)).toContain('/api');
    expect(lastOut(e)).toContain('/admin');
  });
});

describe('the contract completes through the API', () => {
  it('pushes a message, the TVs pick it up, and trace stays under 100', () => {
    const e = gym();
    term(e, 'ssh signage@signage-ctl');
    term(e, 'Pump1tUp!');
    term(e, 'curl -s -u signage:Pump1tUp! -d "msg=POWERED BY SOUP" http://10.0.7.40:8080/api/playlist');
    expect(e.getState().objectives.find((o) => o.id === 'tv')!.done).toBe(true);
    term(e, 'curl -s http://10.0.7.41:9000/');
    expect(lastOut(e)).toContain('TICKER POWERED BY SOUP');
    expect(e.getState().trace).toBeLessThan(100);
  });
});
