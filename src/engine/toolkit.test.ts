import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { parseScanArgs } from './scanner';

const term = (e: ReturnType<typeof createEngine>, input: string) => e.dispatch({ type: 'term', input });
const lastOut = (e: ReturnType<typeof createEngine>, n = 40) => e.getState().terminal.slice(-n).map((l) => l.text).join('\n');

describe('toolkit wired into the terminal', () => {
  it('scan prints nmap-style output from the port tables', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    const o = lastOut(e);
    expect(o).toContain('Nmap scan report for signage-ctl (10.0.7.40)');
    expect(o).toContain('Host is up');
    expect(o).toMatch(/PORT\s+STATE\s+SERVICE\n/);
    expect(o).toMatch(/22\/tcp\s+open\s+ssh/);
    expect(o).not.toContain('SignageCtl 3.4 shell'); // no versions without -sV
    expect(o).toContain('(4 hosts up)');
  });
  it('scan -sV shows versions and -p filters ports', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan -sV -p 22,23 signage-ctl');
    const o = lastOut(e);
    expect(o).toMatch(/PORT\s+STATE\s+SERVICE\s+VERSION/);
    expect(o).toMatch(/22\/tcp\s+open\s+ssh\s+SignageCtl 3.4 shell/);
    expect(o).toMatch(/23\/tcp\s+closed\s+telnet/);
    expect(o).toContain('(1 host up)');
    expect(o).not.toContain('8080/tcp');
  });
  it('bad scan flags error out', () => {
    expect(typeof parseScanArgs(['-p'])).toBe('string');
    expect(typeof parseScanArgs(['--yolo'])).toBe('string');
  });
  it('pipes run on the files of the host you are on', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect frontdesk-pc');
    term(e, 'grep -i pass notes.txt | wc -l');
    expect(e.getState().terminal.at(-1)!.text).toBe('2');
    expect(e.getState().flags.foundCreds).toBe(true); // reading notes via grep counts
  });
  it('login-gated hosts block the toolkit until you log in', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    term(e, 'connect signage-ctl');
    term(e, 'cat playlist.cfg');
    expect(e.getState().terminal.at(-1)!.text).toContain('permission denied');
    term(e, 'login signage Pump1tUp!');
    term(e, 'grep -c online signage.log');
    expect(e.getState().terminal.at(-1)!.text).toBe('2');
  });
  it('your relay has its own files and the hash cracker', () => {
    const e = createEngine();
    term(e, 'ls wordlists');
    expect(e.getState().terminal.at(-1)!.text).toContain('rockyou-lite.txt');
    term(e, 'crack 5f4dcc3b5aa765d61d8327deb882cf99 wordlists/rockyou-lite.txt');
    expect(e.getState().terminal.at(-1)!.text).toContain(': password');
    expect(e.getState().terminal.at(-1)!.kind).toBe('out');
  });
  it('non-toolkit verbs cannot be piped, errors print as errors', () => {
    const e = createEngine();
    term(e, 'shop | grep relay');
    expect(e.getState().terminal.at(-1)!.kind).toBe('err');
    term(e, 'cat nope.txt');
    expect(e.getState().terminal.at(-1)!.kind).toBe('err');
  });
});
