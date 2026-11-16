import { createEngine } from './engine/engine';
import type { WindowId } from './contract';
import { createDesktop } from './ui/desktop';
import { createBridge, type Bridge } from './ui/sync';
import { windowIds } from './ui/windows';
import { createDen, type Den } from './den/den';
import { withAiGhost } from './engine/aiGhost';
import { withAutosave, type Autosave } from './engine/autosave';
import { readSave, saveSummary, type StorageLike } from './engine/save';
import './styles.css';
import './personalities.css';

// Dev/test only: drive animation with timers when the page is in a hidden pane (rAF is paused there).
if (import.meta.env.DEV && new URLSearchParams(location.search).has('timerloop')) {
  window.requestAnimationFrame = (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 33) as unknown as number;
  window.cancelAnimationFrame = (id: number) => window.clearTimeout(id);
}

const root = document.querySelector<HTMLElement>('#app')!;
const requested = new URLSearchParams(location.search).get('win');
const popoutId = windowIds.includes(requested as WindowId) ? requested as WindowId : null;
let bridge: Bridge;
// Save/load: only the main tab reads or writes the save. Pop-outs never touch it.
let store: StorageLike | null = null;
try { store = popoutId ? null : window.localStorage; } catch { store = null; }
const saved = readSave(store);
let autosave: Autosave<ReturnType<typeof createEngine>> | null = null;
const bootMenu = saved ? {
  summary: saveSummary(saved, Object.keys(saved.forum).length),
  onContinue: () => { autosave?.game.dispatch({ type: 'load', save: saved }); autosave?.enable(); },
  onNewGame: () => { autosave?.clear(); autosave?.enable(); autosave?.game.dispatch({ type: 'reset' }); }, // the cold open follows the reset (see callbacks.state)
} : undefined;
const desktop = createDesktop(root, popoutId, action => bridge.dispatch(action), id => bridge.popout(id), bootMenu);
// The 3D den is the main view on the main tab. Pop-outs stay plain 2D windows.
let den: Den | null = null;
if (!popoutId) {
  den = createDen(root, {
    focus: id => desktop.setView('focus', id),
    room: () => { desktop.setView('den'); },
    desktop: () => { desktop.setView('desktop'); },
    dispatch: action => bridge.dispatch(action),
    screenRect: r => desktop.setScreenRect(r),
  });
  desktop.setView(den ? 'den' : 'desktop');
  // first run (no save yet): the cold open plays once per browser session after the boot text
  if (!saved) {
    let seen = false;
    try { seen = sessionStorage.getItem('undercity.introSeen') === '1'; } catch { /* optional */ }
    if (!seen) window.addEventListener('undercity:booted', () => {
      try { sessionStorage.setItem('undercity.introSeen', '1'); } catch { /* optional */ }
      den?.intro();
    }, { once: true });
  }
}
// every new game (boot menu, ending card, terminal `reset`) replays the cold open; Continue/load never bumps it
let lastResets = 0;
const callbacks = {
  state: (s: Parameters<typeof desktop.state>[0]) => {
    desktop.state(s);
    den?.state(s);
    if (s.resets > lastResets) { lastResets = s.resets; den?.intro(); }
  },
  popped: desktop.popped,
  connection: desktop.connection,
  notify: desktop.notify,
};
// Detached views never create an engine or advance the simulation.
const engine = popoutId ? null : createEngine();
// autosave stays off until the boot menu choice when a save exists (so a fresh engine can't overwrite it)
autosave = engine ? withAutosave(engine, store, { enabled: !saved }) : null;
// optional real-model ghost (dev server /api/ghost); starts in simulated mode every page load
const game = autosave ? withAiGhost(autosave.game, { fetch: (u, i) => window.fetch(u, i), sessionId: crypto.randomUUID() }) : null;
bridge = createBridge(game, popoutId, callbacks);
if (import.meta.env.DEV && engine) Object.assign(window as unknown as Record<string, unknown>, { __game: autosave!.game, __engine: engine, __ghost: game, __autosave: autosave });

if (import.meta.hot) import.meta.hot.dispose(() => {
  bridge.destroy();
  den?.destroy();
  desktop.destroy();
  root.replaceChildren();
});
