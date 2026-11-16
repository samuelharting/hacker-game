// Autosave: wraps the engine on the host tab and writes campaign progress after
// every player action (not on idle ticks, except when a tick changes the job phase,
// e.g. the trace burns you). Disabled until the boot menu choice is made.
import type { Action, Engine } from '../contract';
import { clearSave, writeSave, type StorageLike } from './save';

export interface Autosave<E extends Engine> {
  game: E;
  enable(): void;
  clear(): void;
  readonly saves: number;
}

export function withAutosave<E extends Engine>(engine: E, store: StorageLike | null, opts: { enabled?: boolean } = {}): Autosave<E> {
  let enabled = opts.enabled ?? true;
  let saves = 0;
  let lastPhase = engine.getState().jobPhase;
  const save = () => {
    if (enabled && writeSave(store, engine.getState())) saves++;
  };
  const game = Object.create(engine) as E;
  game.dispatch = (a: Action) => {
    engine.dispatch(a);
    const phase = engine.getState().jobPhase;
    // the dev-server ghost probe (aiInfo) fires on every load: not a player action, never saves
    if ((a.type !== 'tick' && a.type !== 'aiInfo') || phase !== lastPhase) save();
    lastPhase = phase;
  };
  return {
    game,
    enable() { enabled = true; save(); },
    clear() { clearSave(store); },
    get saves() { return saves; },
  };
}
