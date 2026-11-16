import { describe, expect, it } from 'vitest';
import { createEngine } from './engine';
import { toSave } from './save';

// state.resets drives the den's cold open: every new game bumps it, Continue (load) never does.
describe('new game counter (cold open replay)', () => {
  it('bumps on the reset action (boot menu / ending card new game)', () => {
    const e = createEngine();
    expect(e.getState().resets).toBe(0);
    e.dispatch({ type: 'reset' });
    expect(e.getState().resets).toBe(1);
    e.dispatch({ type: 'reset' });
    expect(e.getState().resets).toBe(2);
  });

  it('bumps on terminal `reset`, with or without trailing words, but not on other commands', () => {
    const e = createEngine();
    e.dispatch({ type: 'term', input: 'help' });
    e.dispatch({ type: 'term', input: 'resetx' });
    expect(e.getState().resets).toBe(0);
    e.dispatch({ type: 'term', input: '  reset  ' });
    expect(e.getState().resets).toBe(1);
    e.dispatch({ type: 'term', input: 'reset now' });
    expect(e.getState().resets).toBe(2);
  });

  it('load keeps the counter (Continue never replays the intro) and the save does not carry it', () => {
    const e = createEngine();
    e.dispatch({ type: 'reset' });
    const save = toSave(e.getState());
    expect(JSON.stringify(save)).not.toContain('resets');
    e.dispatch({ type: 'load', save });
    expect(e.getState().resets).toBe(1);
    const fresh = createEngine();
    fresh.dispatch({ type: 'load', save });
    expect(fresh.getState().resets).toBe(0);
  });
});
