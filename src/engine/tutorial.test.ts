import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { tutorialStep } from './tutorial';
import { HELP, helpFor } from './help';
import { SHELL_COMMANDS } from './shell';
import { toSave } from './save';

type E = ReturnType<typeof createEngine>;
const term = (e: E, input: string) => e.dispatch({ type: 'term', input });
const step = (e: E) => tutorialStep(e.getState())?.id ?? null;

describe('first-run tutorial', () => {
  it('walks look -> take -> scan -> read -> login -> tv -> root -> cleanup -> out, then goes away', () => {
    const e = createEngine();
    expect(step(e)).toBe('look');
    e.dispatch({ type: 'tutorial', op: 'look' });
    expect(step(e)).toBe('take');
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    expect(step(e)).toBe('scan');
    term(e, 'scan');
    expect(step(e)).toBe('read');
    term(e, 'connect frontdesk-pc');
    term(e, 'cat notes.txt');
    expect(step(e)).toBe('login');
    term(e, 'connect signage-ctl');
    term(e, 'login signage Pump1tUp!');
    expect(step(e)).toBe('tv');
    term(e, 'tv set "hi"');
    expect(step(e)).toBe('root');
    term(e, 'login admin admin');
    term(e, 'sudo -i');
    term(e, 'cat /root/flag.txt');
    expect(step(e)).toBe('cleanup');
    term(e, 'cleanup');
    expect(step(e)).toBe('out');
    term(e, 'disconnect');
    expect(e.getState().jobPhase).toBe('paid');
    expect(step(e)).toBeNull();
    expect(e.getState().flags.tutDone).toBe(true);
  });
  it('taking the job also clears the look step', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    expect(step(e)).toBe('scan');
  });
  it('creds from the capture count too (skips the read step)', () => {
    const e = createEngine();
    e.dispatch({ type: 'takeJob', id: 'neon-gym' });
    term(e, 'scan');
    e.dispatch({ type: 'onsite', event: 'foundNote' });
    expect(step(e)).toBe('login');
  });
  it('is skippable from the banner or the terminal, survives a save, and comes back with `tutorial on`', () => {
    const e = createEngine();
    e.dispatch({ type: 'tutorial', op: 'skip' });
    expect(step(e)).toBeNull();
    const e2 = createEngine();
    e2.dispatch({ type: 'load', save: toSave(e.getState()) });
    expect(step(e2)).toBeNull();
    term(e2, 'tutorial on');
    expect(step(e2)).toBe('look');
    term(e2, 'tutorial off');
    expect(step(e2)).toBeNull();
  });
  it('does not talk into the terminal or chat (prompts live in the banner)', () => {
    const e = createEngine();
    const chat = e.getState().chat.length;
    e.dispatch({ type: 'tutorial', op: 'look' });
    expect(e.getState().chat.length).toBe(chat);
  });
});

describe('help <command>', () => {
  const GAME_VERBS = ['scan', 'nmap', 'connect', 'ssh', 'login', 'tv', 'logs', 'cleanup', 'disconnect', 'wireshark', 'evidence', 'accuse', 'gig', 'shift', 'solve', 'shop', 'buy', 'status', 'whoami', 'rep', 'achievements', 'clear', 'retry', 'reset', 'tutorial', 'help'];
  it('every toolkit command and game verb has an entry with at least one example', () => {
    for (const c of [...SHELL_COMMANDS, ...GAME_VERBS]) {
      expect(HELP[c], c).toBeDefined();
      expect(HELP[c].examples.length, c).toBeGreaterThan(0);
    }
  });
  it('prints usage + examples in the terminal, and handles aliases and unknowns', () => {
    const e = createEngine();
    term(e, 'help grep');
    const out = e.getState().terminal.slice(-8).map((l) => l.text).join('\n');
    expect(out).toContain('grep [-i -v -c -n]');
    expect(out).toContain('examples:');
    expect(helpFor('exit')).toContain('disconnect');
    term(e, 'help frobnicate');
    expect(e.getState().terminal.at(-1)!.text).toContain('no entry');
  });
});
