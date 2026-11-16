import { createEngine } from './engine/engine';
import type { WindowId } from './contract';
import { createDesktop } from './ui/desktop';
import { createBridge, type Bridge } from './ui/sync';
import { windowIds } from './ui/windows';
import { createDen, type Den } from './den/den';
import { withAiGhost } from './engine/aiGhost';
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
const desktop = createDesktop(root, popoutId, action => bridge.dispatch(action), id => bridge.popout(id));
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
}
const callbacks = {
  state: (s: Parameters<typeof desktop.state>[0]) => { desktop.state(s); den?.state(s); },
  popped: desktop.popped,
  connection: desktop.connection,
  notify: desktop.notify,
};
// Detached views never create an engine or advance the simulation.
const engine = popoutId ? null : createEngine();
// optional real-model ghost (dev server /api/ghost); starts in simulated mode every page load
const game = engine ? withAiGhost(engine, { fetch: (u, i) => window.fetch(u, i), sessionId: crypto.randomUUID() }) : null;
bridge = createBridge(game, popoutId, callbacks);
if (import.meta.env.DEV && engine) Object.assign(window as unknown as Record<string, unknown>, { __game: engine, __ghost: game });

if (import.meta.hot) import.meta.hot.dispose(() => {
  bridge.destroy();
  den?.destroy();
  desktop.destroy();
  root.replaceChildren();
});
