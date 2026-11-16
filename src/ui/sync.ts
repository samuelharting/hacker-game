import type { Action, Engine, GameState, WindowId } from '../contract';
import { windowIds } from './windows';

type Message =
  | { type: 'hello'; host: string | null; client: string; win: WindowId }
  | { type: 'bye'; host: string | null; client: string }
  | { type: 'action'; host: string; client: string; action: Action }
  | { type: 'state'; host: string; state: GameState; popped: WindowId[] }
  | { type: 'shutdown'; host: string };

interface Callbacks {
  state(state: GameState): void;
  popped(ids: WindowId[]): void;
  connection(connected: boolean): void;
  notify(message: string): void;
}

export interface Bridge {
  dispatch(action: Action): void;
  popout(id: WindowId): void;
  destroy(): void;
}

export function createBridge(engine: Engine | null, popoutId: WindowId | null, callbacks: Callbacks): Bridge {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('hacker-game') : null;
  const client = crypto.randomUUID();
  let host: string | null = new URLSearchParams(location.search).get('host');
  if (engine) {
    try {
      host = sessionStorage.getItem('undercity.host') || crypto.randomUUID();
      sessionStorage.setItem('undercity.host', host);
    } catch { host = crypto.randomUUID(); }
  }
  const peers = new Map<string, { win: WindowId; seen: number }>();
  const popups = new Map<WindowId, Window>();
  let lastReceived = 0;
  let broadcastTimer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let stopped = false;
  let previousTime = performance.now();
  const send = (message: Message) => channel?.postMessage(message);

  function popped(): WindowId[] {
    return [...new Set([...popups.keys(), ...[...peers.values()].map(peer => peer.win)])];
  }
  function snapshot(): void {
    if (!engine || !host) return;
    const ids = popped();
    callbacks.popped(ids);
    send({ type: 'state', host, state: engine.getState(), popped: ids });
  }
  function queueSnapshot(): void {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(() => { broadcastTimer = undefined; snapshot(); }, 80);
  }
  function hello(): void {
    if (popoutId) send({ type: 'hello', host, client, win: popoutId });
  }
  if (channel) channel.onmessage = (event: MessageEvent<Message>) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (engine) {
      if (msg.type === 'hello' && (!msg.host || msg.host === host) && windowIds.includes(msg.win)) {
        peers.set(msg.client, { win: msg.win, seen: Date.now() });
        snapshot();
      } else if (msg.type === 'bye' && msg.host === host) {
        const win = peers.get(msg.client)?.win;
        peers.delete(msg.client);
        if (win && ![...peers.values()].some(peer => peer.win === win)) popups.delete(win);
        snapshot();
      } else if (msg.type === 'action' && msg.host === host && peers.has(msg.client)) {
        // Only user actions cross from a detached view. The host alone advances time.
        if (msg.action.type !== 'tick') engine.dispatch(msg.action);
      }
    } else if (msg.type === 'state' && (!host || msg.host === host)) {
      host = msg.host;
      lastReceived = Date.now();
      callbacks.state(msg.state);
      callbacks.connection(true);
    } else if (msg.type === 'shutdown' && msg.host === host) {
      lastReceived = 0;
      callbacks.connection(false);
    }
  };

  const unsubscribe = engine?.subscribe(state => {
    callbacks.state(state);
    queueSnapshot();
  });
  if (engine) {
    callbacks.state(engine.getState());
    callbacks.connection(true);
    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.max(0, Math.min(0.1, (now - previousTime) / 1000));
      previousTime = now;
      engine.dispatch({ type: 'tick', dt });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  } else {
    callbacks.connection(false);
    hello();
  }
  const heartbeat = setInterval(() => {
    if (engine) {
      let changed = false;
      for (const [id, popup] of popups) {
        if (popup.closed) {
          popups.delete(id);
          for (const [key, peer] of peers) if (peer.win === id) peers.delete(key);
          changed = true;
        }
      }
      for (const [key, peer] of peers) {
        // Hidden monitor windows can have heavily throttled timers.
        if (Date.now() - peer.seen > 90_000 && !popups.has(peer.win)) { peers.delete(key); changed = true; }
      }
      if (changed || peers.size) snapshot();
    } else {
      hello();
      if (Date.now() - lastReceived > 4500) callbacks.connection(false);
    }
  }, 1000);

  function leave(): void {
    if (engine && host) send({ type: 'shutdown', host });
    else send({ type: 'bye', host, client });
  }
  window.addEventListener('pagehide', leave);
  const rejoin = () => { if (popoutId) hello(); };
  window.addEventListener('pageshow', rejoin);

  return {
    dispatch(action) {
      if (engine) engine.dispatch(action);
      else if (host && Date.now() - lastReceived < 4500) send({ type: 'action', host, client, action });
      else callbacks.notify('Main desktop is disconnected. Reopen it to continue.');
    },
    popout(id) {
      if (!engine) return;
      if (!channel) { callbacks.notify('This browser does not support synchronized pop-outs.'); return; }
      const existing = popups.get(id);
      if (existing && !existing.closed) { existing.focus(); return; }
      const url = new URL(location.href);
      url.search = '';
      url.searchParams.set('win', id);
      url.searchParams.set('host', host!);
      const popup = window.open(url, '_blank', 'popup,width=900,height=650');
      if (!popup) { callbacks.notify('Pop-up blocked. Allow pop-ups for this site, then try again.'); return; }
      popups.set(id, popup);
      snapshot();
    },
    destroy() {
      stopped = true;
      leave();
      unsubscribe?.();
      cancelAnimationFrame(frame);
      clearInterval(heartbeat);
      clearTimeout(broadcastTimer);
      channel?.close();
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', rejoin);
    },
  };
}
