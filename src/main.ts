import { createEngine } from './engine/engine';
import type { WindowId } from './contract';
import { createDesktop } from './ui/desktop';
import { createBridge, type Bridge } from './ui/sync';
import { windowIds } from './ui/windows';
import './styles.css';

const root = document.querySelector<HTMLElement>('#app')!;
const requested = new URLSearchParams(location.search).get('win');
const popoutId = windowIds.includes(requested as WindowId) ? requested as WindowId : null;
let bridge: Bridge;
const desktop = createDesktop(root, popoutId, action => bridge.dispatch(action), id => bridge.popout(id));
// Detached views never create an engine or advance the simulation.
bridge = createBridge(popoutId ? null : createEngine(), popoutId, desktop);

if (import.meta.hot) import.meta.hot.dispose(() => {
  bridge.destroy();
  desktop.destroy();
  root.replaceChildren();
});
